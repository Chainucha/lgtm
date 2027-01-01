import { serveStatic } from '@hono/node-server/serve-static';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { compress } from 'hono/compress';
import { etag } from 'hono/etag';
import { secureHeaders } from 'hono/secure-headers';
import { z } from 'zod';
import { MOST_AGENTS } from '../core/split.ts';
import { PERIODS } from '../core/statistics.ts';
import { NotAllowed, type Task } from '../core/task.ts';
import { HostError } from '../host/host.ts';
import { FileMistake, tokenLimit } from '../store/files.ts';
import { FileChanged, WrongValues } from '../store/whole-file.ts';
import { isFar, onlyFromPage, requireToken, type Tailscale } from './access.ts';
import type { Adviser } from './adviser.ts';
import type { Call } from './commands.ts';
import type { Database } from './database.ts';
import type { Messages } from './messages.ts';
import type { Post } from './post.ts';
import type { Queue } from './queue.ts';
import type { Reviews } from './review.ts';
import type { Sessions, ShowAnswer } from './sessions.ts';
import type { SettingsFiles, SettingsProblems } from './settings.ts';
import type { StatisticsReader } from './statistics.ts';
import type { TeamProblems, Teams } from './teams.ts';
import { BOARD_VIEWS, type createBoardStore } from '../store/board.ts';

const callBody = z.object({ args: z.array(z.string()), cwd: z.string(), terminal: z.string().nullable(), claude: z.number().int().positive().nullable().default(null) });
const listenBody = z.object({ id: z.string().min(1), chat: z.string().min(1), claude: z.number().int().positive(), terminal: z.string().nullable() });
const commentBody = z.object({ decision: z.string().nullable(), text: z.string().trim().min(1).max(10_000) });
const answerBody = z.object({ question: z.string(), number: z.number().int().positive().optional(), text: z.string().trim().min(1).max(10_000), forAll: z.boolean().default(false) });
const lookBody = z.object({ decision: z.string(), look: z.string().regex(/^[0-9a-f]{64}$/) });
const phoneBody = z.object({ endpoint: z.string().max(2_000), keys: z.object({ p256dh: z.string().regex(/^[\w-]{87}=?$/), auth: z.string().regex(/^[\w-]{22}(==)?$/) }) });
const endpointBody = z.object({ endpoint: z.string().max(2_000) });
const approveBody = z.object({ parts: z.array(z.string()), looked: z.array(z.string()).optional(), version: z.string(), commit: z.string().nullable(), goesAlong: z.array(z.string()).default([]) });
const remarksBody = z.object({ run: z.number().int(), fix: z.boolean() });
const queueBody = z.object({ tasks: z.array(z.number().int().positive()).max(1_000) });
const modelBody = z.object({ step: z.string(), model: z.string().nullable(), order: z.object({ window: z.string().max(40), number: z.number() }).optional() });
const showBody = z.object({ id: z.string() });
const noteBody = z.object({ text: z.string().max(5_000) });
const spot = z.number().min(-1e6).max(1e6).nullable();
const placesBody = z.object({ view: z.enum(BOARD_VIEWS), moved: z.array(z.object({ card: z.string().min(1).max(200), x: spot, y: spot })).max(500) });
const versionBody = z.object({ version: z.string().nullable() });
const teamBody = versionBody.extend({ team: z.unknown() });
const generalBody = versionBody.extend({ settings: z.unknown() });
const projectBody = z.object({ version: z.string(), project: z.unknown() });
const lessonBody = z.object({ state: z.enum(['in use', 'rejected']) });
const pruneBody = z.object({
  pictures: z.array(z.object({ task: z.int().positive(), pictures: z.int().positive() })).max(10_000),
  lessons: z.array(z.object({ id: z.int().positive(), state: z.enum(['in use', 'out of date', 'rejected']) })).max(10_000),
});
const howMany = z.int().nonnegative();
const copyToGo = z.object({ folder: z.string(), own: z.array(z.object({ name: z.string(), bytes: howMany, files: howMany.optional(), largest: z.array(z.string()).optional(), mark: z.string().optional() })) });
const removalBody = z.object({ lines: howMany, comments: howMany, pictures: howMany, files: howMany, copy: copyToGo.nullable(), others: z.array(copyToGo).optional(), after: z.array(z.int().positive()) });
const swarmBody = z.object({ most: z.number().int().min(2).max(MOST_AGENTS).nullable() });
const tokenLimitBody = z.object({ limit: tokenLimit.nullable() });
const retryBody = z.object({ why: z.string().trim().max(10_000) });

/** What a hook gets. Null means that there is nothing to wait for. */
export type Heard = { text: string | null };

export type Service = { command: (call: Call) => Promise<string>; listen: Post['listen']; reviews: Reviews; queue: Pick<Queue, 'sort' | 'remove'>; sessions: Sessions; task: (id: number) => Task; board: ReturnType<typeof createBoardStore>; teams: Teams; settings: SettingsFiles; adviser: Adviser; messages: Messages; database: Database; statistics: Pick<StatisticsReader, 'read'> };
type Options = { token: string; port: number; tailscale: () => Promise<Tailscale | null>; webDir: string; proofDir: string; service: () => Service };

const idOf = (c: Context) => Number(c.req.param('id'));

async function readBody<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  const body = schema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw new NotAllowed('That does not fit the running lgtm. Restart lgtm and load the page again');
  return body.data;
}

export function createApp({ token, port, tailscale, webDir, proofDir, service }: Options) {
  const app = new Hono();
  app.use(
    secureHeaders({
      contentSecurityPolicy: { defaultSrc: ["'self'"], frameAncestors: ["'none'"] },
    }),
  );
  app.use(requireToken({ token, port, tailscale }));
  app.use(compress());
  app.use('/api/*', bodyLimit({ maxSize: 1024 * 1024 }));
  // The page asks every few seconds. "Nothing changed" is a much shorter answer than the same list again.
  app.use('/api/*', etag(), async (c, next) => {
    await next();
    if (c.req.method === 'GET') c.header('cache-control', 'private, no-cache');
  });
  app.onError((error, c) => {
    if (error instanceof WrongValues) return c.json({ problems: error.problems } satisfies TeamProblems & SettingsProblems, 400);
    if (error instanceof FileChanged) return c.text(error.message, 409);
    const expected = error instanceof NotAllowed || error instanceof FileMistake || error instanceof HostError;
    if (!expected) console.error(error);
    return c.text(expected ? error.message : `lgtm has a bug: ${error.message}`, expected ? 400 : 500);
  });

  app.post('/api/command', async (c) => c.text(await service().command(await readBody(c, callBody))));

  /** The answer comes when there is a message, which can take days. */
  app.post('/api/listen', async (c) => {
    const listener = await readBody(c, listenBody);
    return c.json({ text: await service().listen(listener, c.req.raw.signal) } satisfies Heard);
  });

  app.get('/api/tasks', async (c) => c.json(await service().reviews.list()));
  app.get('/api/tasks/:id{[0-9]+}', async (c) => c.json(await service().reviews.read(idOf(c))));

  app.use('/api/sessions/*', onlyFromPage());
  app.get('/api/sessions', async (c) => c.json(await service().sessions.list()));
  app.post('/api/sessions/show', async (c) => {
    return c.json((await service().sessions.show((await readBody(c, showBody)).id)) satisfies ShowAnswer);
  });

  app.use('/api/board/*', onlyFromPage());
  app.get('/api/board', (c) => c.json(service().board.read()));
  app.put('/api/board/places', async (c) => {
    const { view, moved } = await readBody(c, placesBody);
    for (const place of moved) service().board.move({ view, ...place });
    return c.body(null, 204);
  });
  app.delete(`/api/board/places/:view{${BOARD_VIEWS.join('|')}}`, (c) => {
    service().board.tidy(c.req.param('view') as (typeof BOARD_VIEWS)[number]);
    return c.body(null, 204);
  });
  app.put('/api/board/notes/:note{[a-f0-9-]{36}}', async (c) => {
    service().board.saveNote({ id: c.req.param('note'), ...(await readBody(c, noteBody)) });
    return c.body(null, 204);
  });
  app.delete('/api/board/notes/:note{[a-f0-9-]{36}}', (c) => {
    service().board.dropNote(c.req.param('note'));
    return c.body(null, 204);
  });

  app.use('/api/queue/*', onlyFromPage());
  app.put('/api/queue/:project', async (c) => {
    service().queue.sort(c.req.param('project'), (await readBody(c, queueBody)).tasks);
    return c.body(null, 204);
  });
  app.delete('/api/queue/tasks/:id{[0-9]+}', (c) => {
    service().queue.remove(idOf(c));
    return c.body(null, 204);
  });

  // The store checks the id, so that a wrong one gets a reason as an answer.
  app.use('/api/teams/*', onlyFromPage());
  app.get('/api/teams', (c) => c.json(service().teams.list()));
  app.put('/api/teams/:team', async (c) => {
    const { version, team } = await readBody(c, teamBody);
    return c.json(service().teams.save(c.req.param('team'), version, team));
  });
  app.post('/api/teams/:team/reset', async (c) => c.json(service().teams.reset(c.req.param('team'), (await readBody(c, versionBody)).version)));
  app.delete('/api/teams/:team', (c) => {
    service().teams.remove(c.req.param('team'));
    return c.body(null, 204);
  });

  app.use('/api/settings/*', onlyFromPage());
  app.get('/api/settings', (c) => c.json(service().settings.read(isFar(c))));
  app.put('/api/settings/general', async (c) => {
    const { version, settings } = await readBody(c, generalBody);
    return c.json(service().settings.saveGeneral(version, settings, isFar(c)));
  });
  app.put('/api/settings/projects/:project', async (c) => {
    const { version, project } = await readBody(c, projectBody);
    return c.json(service().settings.saveProject(c.req.param('project'), version, project, isFar(c)));
  });

  app.get('/api/statistics', async (c) => {
    const { project = null, days } = c.req.query();
    return c.json(await service().statistics.read({ project, days: PERIODS.find((one) => String(one) === days) ?? null }));
  });

  app.use('/api/database/*', onlyFromPage());
  app.get('/api/database', (c) => c.json(service().database.read()));
  app.post('/api/database/backup', (c) => c.json(service().database.backup()));
  app.get('/api/database/tasks/:id{[0-9]+}', async (c) => c.json(await service().database.removal(idOf(c))));
  app.post('/api/database/tasks/:id{[0-9]+}/remove', async (c) => c.json(await service().database.remove(idOf(c), await readBody(c, removalBody))));
  app.post('/api/database/prune', async (c) => c.json(service().database.prune(await readBody(c, pruneBody))));

  app.use('/api/lessons/*', onlyFromPage());
  app.get('/api/lessons', (c) => c.json(service().adviser.lessons()));
  app.post('/api/lessons/read', (c) => c.text(service().adviser.readTasks()));
  app.post('/api/lessons/show', async (c) => {
    const agent = service().adviser.reader();
    if (!agent) throw new NotAllowed('The adviser is not reading now');
    return c.json((await service().sessions.showAgent(agent)) satisfies ShowAnswer);
  });
  app.put('/api/lessons/:id{[0-9]+}', async (c) => {
    service().adviser.choose(idOf(c), (await readBody(c, lessonBody)).state);
    return c.body(null, 204);
  });

  app.use('/api/phones/*', onlyFromPage());
  app.get('/api/phones', (c) => c.json({ publicKey: service().messages.publicKey }));
  app.post('/api/phones', async (c) => {
    const { endpoint, keys } = await readBody(c, phoneBody);
    // The access check has compared this address with the ones lgtm has.
    service().messages.add({ endpoint, ...keys }, c.req.header('origin')!);
    return c.body(null, 204);
  });
  app.post('/api/phones/remove', async (c) => {
    service().messages.remove((await readBody(c, endpointBody)).endpoint);
    return c.body(null, 204);
  });
  app.post('/api/phones/test', async (c) => {
    await service().messages.test((await readBody(c, endpointBody)).endpoint);
    return c.body(null, 204);
  });

  app.use('/api/contests/*', onlyFromPage());
  app.get('/api/contests/:id{[0-9]+}', async (c) => c.json(await service().reviews.readContest(idOf(c))));
  app.post('/api/contests/:id{[0-9]+}/none', async (c) => {
    await service().reviews.pickNone(idOf(c));
    return c.body(null, 204);
  });

  app.use('/api/tasks/:id/*', onlyFromPage());
  app.post('/api/tasks/:id{[0-9]+}/alone', async (c) => {
    await service().reviews.goOnAlone(idOf(c));
    return c.body(null, 204);
  });
  app.post('/api/tasks/:id{[0-9]+}/advice', (c) => {
    service().adviser.ask(idOf(c));
    return c.body(null, 204);
  });
  app.post('/api/tasks/:id{[0-9]+}/show', async (c) => {
    return c.json((await service().sessions.showTask(service().task(idOf(c)))) satisfies ShowAnswer);
  });
  app.post('/api/tasks/:id{[0-9]+}/answer', async (c) => {
    const { number, ...answer } = await readBody(c, answerBody);
    service().reviews.answer(idOf(c), { ...answer, ...(number !== undefined && { number }) });
    return c.body(null, 204);
  });
  app.post('/api/tasks/:id{[0-9]+}/looks', async (c) => {
    const { decision, look } = await readBody(c, lookBody);
    service().reviews.look(idOf(c), decision, look);
    return c.body(null, 204);
  });
  app.post('/api/tasks/:id{[0-9]+}/comments', async (c) => {
    const { decision, text } = await readBody(c, commentBody);
    service().reviews.comment(idOf(c), decision, text);
    return c.body(null, 204);
  });
  app.delete('/api/tasks/:id{[0-9]+}/comments/:comment{[0-9]+}', (c) => {
    service().reviews.dropComment(idOf(c), Number(c.req.param('comment')));
    return c.body(null, 204);
  });
  app.post('/api/tasks/:id{[0-9]+}/approve', async (c) => {
    const { parts, looked, ...seen } = await readBody(c, approveBody);
    await service().reviews.approve(idOf(c), parts, seen, looked);
    return c.body(null, 204);
  });
  app.post('/api/tasks/:id{[0-9]+}/changes', (c) => {
    service().reviews.askForChanges(idOf(c));
    return c.body(null, 204);
  });
  app.post('/api/tasks/:id{[0-9]+}/remarks', async (c) => {
    const { run, fix } = await readBody(c, remarksBody);
    service().reviews.choose(idOf(c), run, fix);
    return c.body(null, 204);
  });
  app.post('/api/tasks/:id{[0-9]+}/model', async (c) => {
    const { step, model, order } = await readBody(c, modelBody);
    service().reviews.chooseModel(idOf(c), step, model, order);
    return c.body(null, 204);
  });
  app.post('/api/tasks/:id{[0-9]+}/swarm', async (c) => {
    service().reviews.setSwarm(idOf(c), (await readBody(c, swarmBody)).most);
    return c.body(null, 204);
  });
  app.post('/api/tasks/:id{[0-9]+}/token-limit', async (c) => {
    service().reviews.setTokenLimit(idOf(c), (await readBody(c, tokenLimitBody)).limit);
    return c.body(null, 204);
  });
  app.delete('/api/tasks/:id{[0-9]+}/after/:other{[0-9]+}', (c) => {
    service().reviews.stopWaiting(idOf(c), Number(c.req.param('other')));
    return c.body(null, 204);
  });
  app.post('/api/tasks/:id{[0-9]+}/retry', async (c) => {
    service().reviews.retry(idOf(c), (await readBody(c, retryBody)).why);
    return c.body(null, 204);
  });

  // Logs and pictures. The address allows only names that lgtm gives, so nothing else in the folder can be read.
  app.get('/proof/:task{[0-9]+}/:run{[0-9]+}/:file{[a-z0-9-]+\\.(?:png|log)}', serveStatic({
    root: proofDir,
    rewriteRequestPath: (path) => path.replace(/^\/proof/, ''),
    onFound: (path, c) => {
      if (path.endsWith('.log')) c.header('content-type', 'text/plain; charset=utf-8');
    },
  }));
  // The build puts a code of the content in the names under assets, so those never change. The page itself must be asked for each time, or an update would not show.
  app.use('/assets/*', serveStatic({ root: webDir, onFound: (_path, c) => c.header('cache-control', 'private, max-age=31536000, immutable') }));
  app.use(serveStatic({ root: webDir, onFound: (_path, c) => c.header('cache-control', 'no-cache') }));
  return app;
}

import { serveStatic } from '@hono/node-server/serve-static';
import { type Context, Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { secureHeaders } from 'hono/secure-headers';
import { z } from 'zod';
import { NotAllowed, type Task } from '../core/task.ts';
import { HostError } from '../host/host.ts';
import { FileMistake } from '../store/files.ts';
import { onlyFromPage, requireToken } from './access.ts';
import type { Call } from './commands.ts';
import type { Reviews } from './review.ts';
import type { Sessions } from './sessions.ts';

const callBody = z.object({ args: z.array(z.string()), cwd: z.string(), terminal: z.string().nullable() });
const commentBody = z.object({ decision: z.string().nullable(), text: z.string().trim().min(1).max(10_000) });
const approveBody = z.object({ parts: z.array(z.string()), version: z.string() });
const showBody = z.object({ id: z.string() });
const retryBody = z.object({ why: z.string().trim().max(10_000) });

export type Service = { command: (call: Call) => Promise<string>; reviews: Reviews; sessions: Sessions; task: (id: number) => Task };
type Options = { token: string; port: number; webDir: string; proofDir: string; service: () => Service };

const idOf = (c: Context) => Number(c.req.param('id'));

async function readBody<T>(c: Context, schema: z.ZodType<T>): Promise<T> {
  const body = schema.safeParse(await c.req.json().catch(() => null));
  if (!body.success) throw new NotAllowed('That does not fit the running lgtm. Restart lgtm and load the page again');
  return body.data;
}

export function createApp({ token, port, webDir, proofDir, service }: Options) {
  const app = new Hono();
  app.use(
    secureHeaders({
      contentSecurityPolicy: { defaultSrc: ["'self'"], frameAncestors: ["'none'"] },
    }),
  );
  app.use(requireToken({ token, port }));
  app.use('/api/*', bodyLimit({ maxSize: 1024 * 1024 }));
  app.onError((error, c) => {
    const expected = error instanceof NotAllowed || error instanceof FileMistake || error instanceof HostError;
    if (!expected) console.error(error);
    return c.text(expected ? error.message : `lgtm has a bug: ${error.message}`, expected ? 400 : 500);
  });

  app.post('/api/command', async (c) => c.text(await service().command(await readBody(c, callBody))));

  app.get('/api/tasks', async (c) => c.json(await service().reviews.list()));
  app.get('/api/tasks/:id{[0-9]+}', async (c) => c.json(await service().reviews.read(idOf(c))));

  app.use('/api/sessions/*', onlyFromPage({ port }));
  app.get('/api/sessions', async (c) => c.json(await service().sessions.list()));
  app.post('/api/sessions/show', async (c) => {
    await service().sessions.show((await readBody(c, showBody)).id);
    return c.body(null, 204);
  });

  app.use('/api/tasks/:id/*', onlyFromPage({ port }));
  app.post('/api/tasks/:id{[0-9]+}/show', async (c) => {
    await service().sessions.showTask(service().task(idOf(c)));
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
    const { parts, version } = await readBody(c, approveBody);
    await service().reviews.approve(idOf(c), parts, version);
    return c.body(null, 204);
  });
  app.post('/api/tasks/:id{[0-9]+}/changes', (c) => {
    service().reviews.askForChanges(idOf(c));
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
  app.use(serveStatic({ root: webDir }));
  return app;
}

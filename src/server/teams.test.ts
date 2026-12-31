import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, test } from 'vitest';
import type { Team } from '../core/loop.ts';
import { READY_MADE } from '../core/ready-made.ts';
import { addReadyMadeTeams, defaultSettings, readProjects, type Settings } from '../store/files.ts';
import { createApp, type Service } from './app.ts';
import { createTeams, type TeamLine, type TeamsAnswer } from './teams.ts';

const token = 'right-token';
const page = 'lgtm.localhost:4517';
const fromPage = { host: page, cookie: `lgtm=${token}`, origin: `http://${page}` };
const fromCommand = { host: '127.0.0.1:4517', authorization: `Bearer ${token}` };

let home: string;
let general: Settings;
let app: ReturnType<typeof createApp>;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-teams-'));
  general = defaultSettings();
  addReadyMadeTeams(home);
  mkdirSync(join(home, 'projects'));
  mkdirSync(join(home, 'claude/agents'), { recursive: true });
  writeFileSync(join(home, 'claude/agents/boss.md'), '---\nname: boss\ndescription: Asks questions\ntools: Read\n---\nPRIVATE WORDS');
  mkdirSync(join(home, 'shop/.claude/agents'), { recursive: true });
  writeFileSync(join(home, 'shop/.claude/agents/db.md'), '---\nname: db\ndescription: Knows the tables\n---\n');
  writeFileSync(join(home, 'projects/shop.yaml'), `name: Shop\nfolder: ${JSON.stringify(join(home, 'shop'))}\nteam: build\n`);
  const teams = createTeams({ home, projects: () => readProjects(home), general: () => general, claude: join(home, 'claude') });
  app = createApp({ token, port: 4517, tailscale: async () => null, webDir: home, proofDir: home, service: () => ({ teams }) as unknown as Service });
});

const send = (method: string, path: string, body?: unknown, headers: Record<string, string> = fromPage) =>
  app.request(`http://${headers.host}${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, ...(body !== undefined && { body: JSON.stringify(body) }) });
const all = async () => (await (await send('GET', '/api/teams')).json()) as TeamsAnswer;
const get = async (id: string) => (await all()).teams.find((team) => team.id === id);
const put = (id: string, version: string | null, team: unknown) => send('PUT', `/api/teams/${id}`, { version, team });
const build = READY_MADE.build!;
const renamed: Team = { ...build, name: 'Ours' };

test('the page gets every team and the agents a step can use, but never the words of an agent', async () => {
  const text = await (await send('GET', '/api/teams')).text();
  const { teams, roles, models } = JSON.parse(text) as TeamsAnswer;
  expect(models).toEqual(['haiku', 'sonnet', 'opus']);
  expect(teams.map(({ id }) => id)).toEqual(['build', 'design', 'research']);
  expect(teams[0]).toEqual({ id: 'build', version: expect.stringMatching(/./), team: build, mode: 'standard', readyMade: true, usedBy: ['General in Settings', 'shop'], problem: null });
  expect(roles.slice(0, 2)).toEqual([
    { name: 'boss', description: 'Asks questions', canRunCommands: false, where: 'user' },
    { name: 'db', description: 'Knows the tables', canRunCommands: true, where: 'project', projects: ['shop'] },
  ]);
  expect(text).not.toContain('PRIVATE');
});

test('a saved team comes back with a new version, and is custom until it is as ready-made again', async () => {
  const before = (await get('build'))!;
  const saved = await put('build', before.version, renamed);
  expect(saved.status).toBe(200);
  const line = (await saved.json()) as TeamLine;
  expect(line).toMatchObject({ id: 'build', team: renamed, mode: 'custom', readyMade: true });
  expect(line.version).not.toBe(before.version);
  expect(await get('build')).toEqual(line);
  expect(await (await put('build', line.version, build)).json()).toMatchObject({ mode: 'standard' });
});

test('an older version is refused with a reason', async () => {
  const { version } = (await get('build'))!;
  await put('build', version, renamed);
  const late = await put('build', version, { ...build, name: 'Late' });
  expect(late.status).toBe(409);
  expect(await late.text()).toContain('changed after the page read it');
  expect(await get('build')).toMatchObject({ team: renamed });
});

test('broken rules come back as a list with the place of each', async () => {
  const { version } = (await get('build'))!;
  const steps = build.steps.map(({ if_fails: _, ...step }) => (step.id === 'plan' ? { ...step, name: '' } : step));
  const empty = await put('build', version, { ...build, steps });
  expect(empty.status).toBe(400);
  expect(await empty.json()).toEqual({ problems: [{ path: ['steps', 0, 'name'], message: 'must not be empty' }] });
  steps[0]!.name = 'Plan';
  const stuck = await put('build', version, { ...build, steps });
  expect(await stuck.json()).toEqual({ problems: [{ path: ['steps', 3, 'if_fails'], message: 'say which step makes the changes you ask for' }] });
  expect(await get('build')).toMatchObject({ version, team: build });
});

test('a new team is made with version null and never replaces another one', async () => {
  const made = await put('docs', null, { ...build, name: 'Docs' });
  expect(await made.json()).toMatchObject({ id: 'docs', team: { name: 'Docs' }, mode: 'custom', readyMade: false, usedBy: [] });
  expect((await put('docs', null, renamed)).status).toBe(409);
  expect((await put('build', null, renamed)).status).toBe(409);
  expect(await get('docs')).toMatchObject({ team: { name: 'Docs' } });
  expect(await get('build')).toMatchObject({ team: build });
});

test('a broken file is shown with its problem, and a reset repairs it', async () => {
  writeFileSync(join(home, 'teams/build.yaml'), 'name: Build\nsteps:\n  - id: do\n    name: Do: it\n');
  const broken = (await get('build'))!;
  expect(broken).toMatchObject({ team: null, mode: 'custom', readyMade: true, usedBy: ['General in Settings', 'shop'], problem: expect.stringContaining('line 4:') });
  expect((await send('POST', '/api/teams/build/reset', { version: 'old' })).status).toBe(409);
  const reset = await send('POST', '/api/teams/build/reset', { version: broken.version });
  expect(await reset.json()).toMatchObject({ team: build, mode: 'standard', problem: null });
});

test('only a team of your own that no project uses can be removed', async () => {
  for (const id of ['docs', 'used']) await put(id, null, build);
  writeFileSync(join(home, 'projects/web.yaml'), 'name: Web\nfolder: C:/web\nteam: used\n');
  const used = await send('DELETE', '/api/teams/used');
  expect(used.status).toBe(400);
  expect(await used.text()).toContain('web');
  expect((await send('DELETE', '/api/teams/design')).status).toBe(400);
  expect((await send('DELETE', '/api/teams/docs')).status).toBe(204);
  expect((await all()).teams.map(({ id }) => id)).toEqual(['build', 'design', 'research', 'used']);
});

test('only the page can change teams, a command with the right token can not', async () => {
  const { version } = (await get('build'))!;
  await put('docs', null, build);
  for (const headers of [fromCommand, { host: page, cookie: `lgtm=${token}` }]) {
    for (const [method, path, body] of [
      ['PUT', '/api/teams/build', { version, team: renamed }],
      ['POST', '/api/teams/build/reset', { version }],
      ['DELETE', '/api/teams/docs', undefined],
    ] as const) expect((await send(method, path, body, headers)).status).toBe(403);
  }
  expect((await send('GET', '/api/teams', undefined, { host: page })).status).toBe(403);
  expect(await get('build')).toMatchObject({ version });
  expect(await get('docs')).toBeDefined();
});

test.each(['..%2fescaped', '..%5cescaped', '%2e%2e%2f%2e%2e%2fescaped', 'Build', 'a%00b', 'C%3aescaped'])('the address /api/teams/%s reaches no file', async (id) => {
  const outside = [join(home, 'escaped.yaml'), join(home, '../escaped.yaml')];
  writeFileSync(outside[0]!, 'name: Outside\n');
  for (const answer of [await put(id, null, renamed), await put(id, 'v', renamed), await send('POST', `/api/teams/${id}/reset`, { version: null }), await send('DELETE', `/api/teams/${id}`)]) {
    expect(answer.status).toBe(400);
    expect(await answer.json()).toMatchObject({ problems: [{ path: ['id'] }] });
  }
  expect(readFileSync(outside[0]!, 'utf8')).toBe('name: Outside\n');
  expect(existsSync(outside[1]!)).toBe(false);
  expect(await get('build')).toMatchObject({ team: build });
});

test('a body that does not fit is refused', async () => {
  expect((await send('PUT', '/api/teams/build', { team: renamed })).status).toBe(400);
  expect((await send('POST', '/api/teams/build/reset', {})).status).toBe(400);
  expect(await get('build')).toMatchObject({ team: build });
});

test('the team that new projects get can not be removed', async () => {
  await put('ours', null, renamed);
  general = { ...general, team: 'ours' };
  // It only follows General, so to give it another team is no way out.
  writeFileSync(join(home, 'projects/follower.yaml'), 'name: Follower\nfolder: C:/follower\n');
  const refused = await send('DELETE', '/api/teams/ours');
  expect(refused.status).toBe(400);
  expect(await refused.text()).toContain('Choose another one under General in Settings first');
  general = defaultSettings();
  expect((await send('DELETE', '/api/teams/ours')).status).toBe(204);
});

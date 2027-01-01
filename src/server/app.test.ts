import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, test, vi } from 'vitest';
import { createApp } from './app.ts';
import type { Reviews } from './review.ts';

const token = 'right-token';
const page = 'lgtm.localhost:4517';
const cli = '127.0.0.1:4517';
const far = 'desk.tail1234.ts.net';
let tailscaleOn = true;
let app: ReturnType<typeof createApp>;
const approved: string[][] = [];
const unlinked: number[][] = [];
const chosen: unknown[][] = [];
const modelsChosen: unknown[][] = [];
const limitsSet: unknown[][] = [];
let tasks: unknown[] = [];
const phonesAdded: string[] = [];
const reviews = { approve: async (_id: number, parts: string[]) => void approved.push(parts), choose: (...choice: unknown[]) => void chosen.push(choice), chooseModel: (...choice: unknown[]) => void modelsChosen.push(choice), setTokenLimit: (...limit: unknown[]) => void limitsSet.push(limit), stopWaiting: (...ids: number[]) => void unlinked.push(ids), list: () => tasks } as unknown as Reviews;

const shown: string[] = [];
const sessions = { list: async () => ({ sessions: [], outsideRead: true, orcaProblem: null }), show: async (id: string) => (shown.push(id), { command: null as null }), showTask: async () => ({ command: 'claude attach a1', says: 'Run this:' }), showAgent: async () => ({ command: null as null }) };

const places: unknown[] = [];
const asked: unknown[][] = [];
const database = { read: () => ({}), backup: () => (asked.push(['backup']), {}), prune: (chosen: unknown) => (asked.push(['prune', chosen]), {}), remove: async (...all: unknown[]) => (asked.push(['remove', ...all]), {}) };
const queued: unknown[] = [];
/** What asks for a message, and how the last one ends. */
const heard: { id: string; signal: AbortSignal; answers: (text: string | null) => void }[] = [];
const hear = ({ id }: { id: string }, signal: AbortSignal) => new Promise<string | null>((answers) => void heard.push({ id, signal, answers }));
const queue = { sort: (...order: unknown[]) => void queued.push(order), remove: (id: number) => void queued.push(id) };
const board = { read: () => ({ places: [], notes: [] }), move: (place: unknown) => void places.push(place), tidy: () => undefined, saveNote: () => undefined, dropNote: () => undefined };

beforeAll(() => {
  const webDir = mkdtempSync(join(tmpdir(), 'lgtm-web-'));
  writeFileSync(join(webDir, 'index.html'), '<title>lgtm</title>');
  mkdirSync(join(webDir, 'assets'));
  writeFileSync(join(webDir, 'assets', 'index-abc123.js'), 'const same = 1;\n'.repeat(500));
  const proofDir = mkdtempSync(join(tmpdir(), 'lgtm-proof-'));
  mkdirSync(join(proofDir, '3', '2'), { recursive: true });
  writeFileSync(join(proofDir, '3', '2', '1-tests.log'), '<b>log</b>');
  writeFileSync(join(proofDir, 'secret.log'), 'no');
  app = createApp({ token, port: 4517, tailscale: async () => (tailscaleOn ? { host: far, login: 'me@example.com' } : null), webDir, proofDir, service: () => ({ command: async () => 'ran', listen: hear, reviews, queue, sessions, task: () => null as never, board, teams: null as never, settings: null as never, adviser: null as never, messages: { add: (phone: { endpoint: string }, page: string) => void phonesAdded.push(`${phone.endpoint} ${page}`) } as never, database: database as never, statistics: { read: async (chosen) => chosen as never } }) });
});

const get = (path: string, headers: Record<string, string>) =>
  app.request(`http://${headers.host}${path}`, { headers });

test.each([
  ['no token', '/', { host: page }],
  ['no token on a missing file', '/nope.js', { host: page }],
  ['a wrong token in the address', '/?token=wrong', { host: page }],
  ['a wrong cookie', '/', { host: page, cookie: 'lgtm=wrong' }],
  ['a wrong bearer token', '/', { host: cli, authorization: 'Bearer wrong' }],
  ['a foreign host name', '/', { host: 'evil.example:4517', authorization: `Bearer ${token}` }],
  ['another port', '/', { host: 'lgtm.localhost:3000', authorization: `Bearer ${token}` }],
  ['a request sent by another site', '/', { host: page, cookie: `lgtm=${token}`, origin: 'http://localhost:3000' }],
  ['the address token on the command-line host', `/?token=${token}`, { host: cli }],
])('%s gets 403', async (_name, path, headers) => {
  const res = await get(path, headers);
  expect(res.status).toBe(403);
  expect(await res.text()).not.toContain(token);
});

test('the start address swaps its token for a cookie and leaves the address clean', async () => {
  const res = await get(`/?token=${token}`, { host: page });
  expect(res.status).toBe(302);
  expect(res.headers.get('location')).toBe('/');
  const cookie = res.headers.get('set-cookie') ?? '';
  expect(cookie).toMatch(/HttpOnly/);
  expect(cookie).toMatch(/SameSite=Strict/);

  const opened = await get('/', { host: page, cookie: cookie.split(';')[0]! });
  expect(opened.status).toBe(200);
  expect(await opened.text()).toContain('<title>lgtm</title>');
});

test('a command needs the token too', async () => {
  const body = JSON.stringify({ args: ['ports'], cwd: 'C:/', terminal: null });
  const send = (headers: Record<string, string>) =>
    app.request(`http://${cli}/api/command`, { method: 'POST', body, headers: { host: cli, ...headers } });
  expect((await send({})).status).toBe(403);
  expect(await (await send({ authorization: `Bearer ${token}` })).text()).toBe('ran');
});

test('a hook gets its message when there is one, and only with the token', async () => {
  const body = { id: 'l1', chat: 'c1', claude: 7, terminal: null };
  const ask = (host: string, more: object, headers: Record<string, string> = {}) =>
    app.request(`http://${host}/api/listen`, { method: 'POST', body: JSON.stringify({ ...body, ...more }), headers: { host, 'content-type': 'application/json', authorization: `Bearer ${token}`, ...headers } });
  expect((await ask(cli, {}, { authorization: '' })).status).toBe(403);
  expect((await ask(cli, { claude: 'no' })).status).toBe(400);
  expect(heard).toEqual([]);
  const answer = ask(cli, {});
  await vi.waitFor(() => expect(heard).toMatchObject([{ id: 'l1' }]));
  heard[0]!.answers('Run: lgtm history 1');
  expect(await (await answer).json()).toEqual({ text: 'Run: lgtm history 1' });
});

test('the command line gets in with a bearer token', async () => {
  const res = await get('/', { host: cli, authorization: `Bearer ${token}` });
  expect(res.status).toBe(200);
});

test('the numbers are for the project and the days in the address, and for everything without them', async () => {
  const chosen = async (query: string) => (await get(`/api/statistics${query}`, { host: page, cookie: `lgtm=${token}` })).json();
  expect(await chosen('')).toEqual({ project: null, days: null });
  expect(await chosen('?project=my%20shop&days=30')).toEqual({ project: 'my shop', days: 30 });
  expect(await chosen('?days=7')).toEqual({ project: null, days: null });
});

test('the address is cleaned even when the browser already has the cookie', async () => {
  const res = await get(`/?token=${token}`, { host: page, cookie: `lgtm=${token}` });
  expect(res.status).toBe(302);
  expect(res.headers.get('location')).toBe('/');
});

const approve = (headers: Record<string, string>) =>
  app.request(`http://${headers.host}/api/tasks/3/approve`, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ parts: ['p1'], version: 'v1', commit: 'c1' }),
  });

test('only the page can choose about what a review found, and only with all of its answer', async () => {
  const choose = (headers: Record<string, string>, body: unknown) =>
    app.request(`http://${headers.host}/api/tasks/3/remarks`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const own = { host: page, cookie: `lgtm=${token}`, origin: `http://${page}` };
  expect((await choose({ host: cli, authorization: `Bearer ${token}` }, { run: 4, fix: false })).status).toBe(403);
  expect((await choose(own, { run: 4 })).status).toBe(400);
  expect(chosen).toEqual([]);
  expect((await choose(own, { run: 4, fix: false })).status).toBe(204);
  expect(chosen).toEqual([[3, 4, false]]);
});

test('only the page can change the limit of tokens for a task, so no agent can give itself more', async () => {
  const set = (headers: Record<string, string>, limit: unknown) =>
    app.request(`http://${headers.host}/api/tasks/3/token-limit`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ limit }) });
  expect((await set({ host: cli, authorization: `Bearer ${token}` }, null)).status).toBe(403);
  const own = { host: page, cookie: `lgtm=${token}`, origin: `http://${page}` };
  for (const wrong of [undefined, 'none', 30, 0, -1]) expect((await set(own, wrong)).status, String(wrong)).toBe(400);
  expect([(await set(own, 30_000_000)).status, (await set(own, null)).status]).toEqual([204, 204]);
  expect(limitsSet).toEqual([[3, 30_000_000], [3, null]]);
});

test('only the page can choose a model, and null takes the choice back', async () => {
  const choose = (headers: Record<string, string>, body: unknown) =>
    app.request(`http://${headers.host}/api/tasks/3/model`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const own = { host: page, cookie: `lgtm=${token}`, origin: `http://${page}` };
  expect((await choose({ host: cli, authorization: `Bearer ${token}` }, { step: 'review', model: 'opus' })).status).toBe(403);
  expect((await choose(own, { step: 'review' })).status).toBe(400);
  const order = { window: 'a', number: 1 };
  expect((await choose(own, { step: 'review', model: 'opus', order })).status).toBe(204);
  // A page from before the update sends no order.
  expect((await choose(own, { step: 'review', model: null })).status).toBe(204);
  expect(modelsChosen).toEqual([[3, 'review', 'opus', order], [3, 'review', null, undefined]]);
});

test('only the page can approve, a command with the right token can not', async () => {
  expect((await approve({ host: cli, authorization: `Bearer ${token}` })).status).toBe(403);
  expect((await approve({ host: page, authorization: `Bearer ${token}` })).status).toBe(403);
  expect(approved).toEqual([]);
  expect((await approve({ host: page, cookie: `lgtm=${token}`, origin: `http://${page}` })).status).toBe(204);
  expect(approved).toEqual([['p1']]);
});

test('only the page can remove a link this way', async () => {
  const remove = (path: string, headers: Record<string, string>) => app.request(`http://${headers.host}${path}`, { method: 'DELETE', headers });
  const mine = { host: page, cookie: `lgtm=${token}`, origin: `http://${page}` };
  expect((await remove('/api/tasks/5/after/3', { host: cli, authorization: `Bearer ${token}` })).status).toBe(403);
  expect((await remove('/api/tasks/5/after/3', { host: page, cookie: `lgtm=${token}` })).status).toBe(403);
  expect((await remove('/api/tasks/5/after/x', mine)).status).toBe(404);
  expect(unlinked).toEqual([]);
  expect((await remove('/api/tasks/5/after/3', mine)).status).toBe(204);
  expect(unlinked).toEqual([[5, 3]]);
});

test('logs open as plain text, and nothing else in the folder opens', async () => {
  const cookie = `lgtm=${token}`;
  const log = await get('/proof/3/2/1-tests.log', { host: page, cookie });
  expect(log.status).toBe(200);
  expect(log.headers.get('content-type')).toContain('text/plain');
  for (const path of ['/proof/secret.log', '/proof/3/2/..%2f..%2fsecret.log', '/proof/3/../secret.log', '/proof/3/2/1-tests.LOG']) {
    expect((await get(path, { host: page, cookie })).status).toBe(404);
  }
});

test('only the page turns messages on, and lgtm keeps the address that the page really has', async () => {
  const add = (headers: Record<string, string>, keys: unknown = { p256dh: 'A'.repeat(87), auth: 'B'.repeat(22) }) =>
    app.request(`http://${headers.host}/api/phones`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ endpoint: 'https://web.push.apple.com/a', keys, page: 'https://evil.example' }) });
  const own = { host: page, cookie: `lgtm=${token}`, origin: `http://${page}` };
  expect((await add({ host: cli, authorization: `Bearer ${token}` })).status).toBe(403);
  expect((await add({ ...own, origin: 'https://evil.example' })).status).toBe(403);
  expect((await add(own, { p256dh: 'short', auth: 'x' })).status).toBe(400);
  expect(phonesAdded).toEqual([]);
  expect((await add(own)).status).toBe(204);
  expect(phonesAdded).toEqual([`https://web.push.apple.com/a http://${page}`]);
});

test('only the page can bring a terminal to the front', async () => {
  const show = (headers: Record<string, string>) =>
    app.request(`http://${headers.host}/api/sessions/show`, { method: 'POST', body: JSON.stringify({ id: 'p1' }), headers });
  expect((await show({ host: cli, authorization: `Bearer ${token}` })).status).toBe(403);
  const answer = await show({ host: page, cookie: `lgtm=${token}`, origin: `http://${page}` });
  expect([answer.status, await answer.json()]).toEqual([200, { command: null }]);
  expect(shown).toEqual(['p1']);
});

test('only the page moves cards, and only to a real place', async () => {
  const put = (body: unknown, headers: Record<string, string>) =>
    app.request(`http://${headers.host}/api/board/places`, { method: 'PUT', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const mine = { host: page, cookie: `lgtm=${token}`, origin: `http://${page}` };
  const moved = [{ card: 'task 1', x: 10, y: 20 }];
  expect((await put({ view: 'project', moved }, { host: cli, authorization: `Bearer ${token}` })).status).toBe(403);
  expect((await put({ view: 'nope', moved }, mine)).status).toBe(400);
  expect((await put({ view: 'project', moved: [{ card: 'task 1', x: 'left', y: 1 }] }, mine)).status).toBe(400);
  expect(places).toEqual([]);
  expect((await put({ view: 'project', moved }, mine)).status).toBe(204);
  expect(places).toEqual([{ view: 'project', card: 'task 1', x: 10, y: 20 }]);
});

test('only the page changes the queue, and only with numbers of tasks', async () => {
  const send = (method: string, path: string, headers: Record<string, string>, body?: unknown) =>
    app.request(`http://${headers.host}/api/queue/${path}`, { method, headers: { 'content-type': 'application/json', ...headers }, ...(body !== undefined && { body: JSON.stringify(body) }) });
  const own = { host: page, cookie: `lgtm=${token}`, origin: `http://${page}` };
  const others: Record<string, string>[] = [{ host: cli, authorization: `Bearer ${token}` }, { host: page, cookie: `lgtm=${token}` }, { ...own, origin: 'https://evil.example' }];
  for (const headers of others) {
    expect((await send('PUT', 'shop', headers, { tasks: [5, 4] })).status).toBe(403);
    expect((await send('DELETE', 'tasks/4', headers)).status).toBe(403);
  }
  for (const body of [null, {}, { tasks: ['4'] }, { tasks: [1.5] }]) expect((await send('PUT', 'shop', own, body)).status).toBe(400);
  expect((await send('DELETE', 'tasks/x', own)).status).toBe(404);
  expect(queued).toEqual([]);
  expect((await send('PUT', 'my%20shop', own, { tasks: [5, 4] })).status).toBe(204);
  expect((await send('DELETE', 'tasks/4', own)).status).toBe(204);
  expect(queued).toEqual([['my shop', [5, 4]], 4]);
});

test('the browser asks for a new page after an update', async () => {
  const res = await get('/', { host: page, cookie: `lgtm=${token}` });
  expect(res.headers.get('cache-control')).toBe('no-cache');
});

test('the app files are sent small and kept, because their names change with their content', async () => {
  const file = await get('/assets/index-abc123.js', { host: page, cookie: `lgtm=${token}`, 'accept-encoding': 'gzip' });
  expect(file.headers.get('cache-control')).toBe('private, max-age=31536000, immutable');
  expect(file.headers.get('content-encoding')).toBe('gzip');
  expect((await file.arrayBuffer()).byteLength).toBeLessThan(500);
});

test('a file that an update removed is not kept as missing', async () => {
  const file = await get('/assets/index-old.js', { host: page, cookie: `lgtm=${token}` });
  expect(file.status).toBe(404);
  expect(file.headers.get('cache-control')).toBeNull();
});

test('the same list is not sent twice, a new one is', async () => {
  const look = (known?: string) => get('/api/tasks', { host: page, cookie: `lgtm=${token}`, 'accept-encoding': 'gzip', ...(known && { 'if-none-match': known }) });
  tasks = [{ id: 1, title: 'long enough to be made smaller '.repeat(100) }];
  const first = await look();
  expect(first.headers.get('content-encoding')).toBe('gzip');
  expect(first.headers.get('cache-control')).toBe('private, no-cache');
  const again = await look(first.headers.get('etag')!);
  expect(again.status).toBe(304);
  expect(await again.text()).toBe('');
  tasks = [];
  expect((await look(first.headers.get('etag')!)).status).toBe(200);
});

test('a kept answer never reaches someone without access', async () => {
  const first = await get('/api/tasks', { host: page, cookie: `lgtm=${token}` });
  expect((await get('/api/tasks', { host: page, 'if-none-match': first.headers.get('etag')! })).status).toBe(403);
});

const mine = { host: far, 'tailscale-user-login': 'me@example.com' };

test('over Tailscale your own account opens the page without the token', async () => {
  expect((await get('/', mine)).status).toBe(200);
  expect((await get('/api/sessions', mine)).status).toBe(200);
});

test.each([
  ['another account', { ...mine, 'tailscale-user-login': 'friend@example.com' }],
  ['a device without an account, or the internet', { host: far }],
  ['another computer in the network', { ...mine, host: 'other.tail1234.ts.net' }],
  ['another website', { ...mine, origin: 'https://evil.example' }],
  ['your account on the address of this computer', { ...mine, host: page }],
  ['your account on the command-line host', { ...mine, host: cli }],
  ['another account that has the token', { host: far, 'tailscale-user-login': 'friend@example.com', authorization: `Bearer ${token}` }],
])('over Tailscale %s gets 403', async (_name, headers) => {
  expect((await get('/', headers)).status).toBe(403);
});

test('while the Tailscale setting is off, nobody gets in that way', async () => {
  tailscaleOn = false;
  try {
    expect((await get('/', mine)).status).toBe(403);
  } finally {
    tailscaleOn = true;
  }
});

test('over Tailscale you can decide on the page, but not send commands', async () => {
  const send = (path: string, headers: Record<string, string>, body: unknown) => app.request(`http://${far}${path}`, { method: 'POST', headers: { ...mine, ...headers }, body: JSON.stringify(body) });
  const approve = (headers: Record<string, string>) => send('/api/tasks/3/approve', headers, { parts: ['far'], version: 'v', commit: null });
  expect((await approve({})).status).toBe(403);
  expect((await approve({ origin: 'https://evil.example' })).status).toBe(403);
  expect(approved).not.toContainEqual(['far']);
  expect((await approve({ origin: `https://${far}` })).status).toBe(204);
  expect(approved).toContainEqual(['far']);
  expect((await send('/api/command', { origin: `https://${far}`, authorization: `Bearer ${token}` }, { args: ['ports'], cwd: 'C:/', terminal: null })).status).toBe(403);
  expect((await send('/api/listen', { origin: `https://${far}`, authorization: `Bearer ${token}` }, { id: 'l1', chat: 'c1', claude: 7, terminal: null })).status).toBe(403);
});

const REMOVAL = { lines: 4, comments: 0, pictures: 2, files: 1, copy: { folder: 'C:/shop.worktrees/task-5', own: [{ name: 'data/shop.sqlite', bytes: 9 }] }, after: [8] };
test.each([
  ['/api/database/backup', {}, ['backup']],
  ['/api/database/prune', { pictures: [{ task: 3, pictures: 2 }], lessons: [] }, ['prune', { pictures: [{ task: 3, pictures: 2 }], lessons: [] }]],
  ['/api/database/tasks/5/remove', REMOVAL, ['remove', 5, REMOVAL]],
])('only the page can send %s, and an agent with the right token can not', async (path, body, does) => {
  asked.length = 0;
  const send = (headers: Record<string, string>) => app.request(`http://${headers.host}${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  const own = { host: page, cookie: `lgtm=${token}`, origin: `http://${page}` };
  const agents: Record<string, string>[] = [{ host: cli, authorization: `Bearer ${token}` }, { host: page, authorization: `Bearer ${token}` }, { host: page, cookie: `lgtm=${token}` }, { ...own, origin: 'https://evil.example' }];
  for (const agent of agents) expect((await send(agent)).status).toBe(403);
  expect(asked).toEqual([]);
  expect((await send(own)).status).toBe(200);
  expect(asked).toEqual([does]);
});

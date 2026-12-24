import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, test } from 'vitest';
import { createApp } from './app.ts';

const token = 'right-token';
const page = 'lgtm.localhost:4517';
const cli = '127.0.0.1:4517';
let app: ReturnType<typeof createApp>;

beforeAll(() => {
  const webDir = mkdtempSync(join(tmpdir(), 'lgtm-web-'));
  writeFileSync(join(webDir, 'index.html'), '<title>lgtm</title>');
  app = createApp({ token, port: 4517, webDir, command: async () => 'ran' });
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

test('the command line gets in with a bearer token', async () => {
  const res = await get('/', { host: cli, authorization: `Bearer ${token}` });
  expect(res.status).toBe(200);
});

test('the address is cleaned even when the browser already has the cookie', async () => {
  const res = await get(`/?token=${token}`, { host: page, cookie: `lgtm=${token}` });
  expect(res.status).toBe(302);
  expect(res.headers.get('location')).toBe('/');
});

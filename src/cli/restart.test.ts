import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { APP_HEADER, lgtmAt } from '../address.ts';
import { hiddenStart, open, restart } from './restart.ts';

let port: number;
const undo: (() => unknown)[] = [];
beforeEach(async () => {
  const free = await answers({});
  ({ port } = free.address() as AddressInfo);
  await close(free);
});
afterEach(async () => {
  for (const step of undo.splice(0).reverse()) await step();
});

async function answers(headers: Record<string, string>, at = 0): Promise<Server> {
  const server = createServer((_, res) => res.writeHead(403, headers).end());
  await new Promise<void>((ready) => server.listen(at, '127.0.0.1', ready));
  undo.push(() => close(server));
  return server;
}
const close = (server: Server) => new Promise((closed) => (server.closeAllConnections(), server.close(closed)));
const live = () => answers({ [APP_HEADER]: '1' }, port);
const GONE = 2 ** 31 - 2;

test('an lgtm that does not stop is not started a second time', async () => {
  await live();
  const launched: unknown[] = [];
  const said = await restart(async () => {}, { port, patience: 200, launch: async (command) => launched.push(command) });
  expect(said).toEqual({ ok: false, text: 'lgtm did not stop, so it was not started again.' });
  expect(launched).toEqual([]);
});

test('waits for a slow start as long as its program runs', async () => {
  const launch = async () => (setTimeout(live, 700), process.pid);
  expect(await restart(async () => {}, { port, launch })).toEqual({ ok: true, text: 'lgtm is live.' });
});

test('says at once that lgtm did not start', async () => {
  const refused = await restart(async () => {}, { port, home: tmpdir(), launch: () => Promise.reject(new Error('Windows refused it with code 2')) });
  expect(refused).toMatchObject({ ok: false, text: expect.stringMatching(/refused it with code 2\. Run "npm start" in/) });
  const ended = await open({ port, home: tmpdir(), launch: async () => GONE });
  expect(ended).toMatchObject({ ok: false, text: expect.stringContaining('lgtm did not start.') });
});

test('only the variables of lgtm itself stand in the command', () => {
  const command = hiddenStart({ LGTM_HOME: 'mine', LGTM_PORT: '4600', LGTM_MODEL: '', CLAUDE_CODE_MESSAGING_TOKEN: 'secret', PATH: 'x' });
  expect(command.slice(2)).toEqual([`LGTM_HOME=${join(process.cwd(), 'mine')}`, 'LGTM_PORT=4600']);
});

/** The real lgtm with a made-up home, port, page and browser. */
function computer() {
  const root = mkdtempSync(join(tmpdir(), 'lgtm-restart-'));
  const home = join(root, "my home & 100% %TEMP% 'x'");
  const web = join(root, 'web');
  mkdirSync(web);
  writeFileSync(join(web, 'index.html'), '<title>lgtm</title>');
  const opened = join(root, 'opened.txt');
  const browser = join(root, 'browser.mjs');
  writeFileSync(browser, `import { appendFileSync } from 'node:fs'; appendFileSync(${JSON.stringify(opened)}, process.argv[2] + '\\n');`);
  // As in a chat of Claude in a terminal of Orca.
  const env = { ...process.env, LGTM_HOME: home, LGTM_PORT: String(port), LGTM_WEB: web, LGTM_BROWSER: browser, CLAUDE_PID: String(process.pid), CLAUDECODE: '1', ORCA_TERMINAL_HANDLE: 'term-1' };
  const lgtm = (...args: string[]) => new Promise<{ code: number | null; said: string }>((resolve) => {
    const child = spawn(process.execPath, [join(import.meta.dirname, 'main.ts'), ...args], { env, windowsHide: true });
    let said = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (said += data));
    child.on('close', (code) => resolve({ code, said: said.trim() }));
  });
  undo.push(async () => {
    await lgtm('stop');
    await expect.poll(() => lgtmAt(port)).toBe(null);
  });
  const read = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
  return { home, lgtm, log: () => read(join(home, 'server.log')), opened: () => read(opened).split('\n').filter(Boolean), token: () => read(join(home, 'token')).trim() };
}

test('restart starts lgtm when it is off, and again when it is on, and open shows its page, also for an agent', async () => {
  const { lgtm, log, opened, token } = computer();
  const first = await lgtm('restart');
  expect(first).toEqual({ code: 0, said: 'lgtm is live.' });
  // The program that started it is gone by now.
  await new Promise((resolve) => setTimeout(resolve, 1_500));
  expect(await lgtmAt(port)).toBe('live');
  const again = await lgtm('restart');
  expect(again).toEqual(first);
  const shown = await lgtm('open');
  expect(shown).toEqual({ code: 0, said: 'lgtm is open in your browser.' });
  expect(opened()).toEqual([`http://lgtm.localhost:${port}/?token=${token()}`]);
  expect(log()).toContain('lgtm is running on');
  expect(log()).not.toContain(token());
}, 60_000);

test('a start that fails says why, without the token, and the log of the run before stays', async () => {
  const { home, lgtm, log } = computer();
  mkdirSync(home);
  writeFileSync(join(home, 'token'), 'secret-token');
  writeFileSync(join(home, 'server.log'), 'it crashed here\n');
  const old = new Date(Date.now() - 3_600_000);
  utimesSync(join(home, 'server.log'), old, old);
  // A mistake in the settings stops a start, and Node prints the line.
  writeFileSync(join(home, 'settings.yaml'), 'secret-token: 1\n');
  const { code, said } = await lgtm('restart');
  expect(code).toBe(1);
  expect(said).toMatch(/^lgtm did not start\. The end of .+server\.log:\n/);
  expect(said).toContain('[token]');
  expect(said).not.toContain('secret-token');
  expect(readFileSync(join(home, 'server.log.1'), 'utf8')).toBe('it crashed here\n');
  // The next try comes at once, and both stay in one file.
  await lgtm('open');
  expect(log().match(/lgtm starts, /g)).toHaveLength(2);
  expect(readFileSync(join(home, 'server.log.1'), 'utf8')).toBe('it crashed here\n');
}, 60_000);

test('a start says which other program has the port', async () => {
  await answers({}, port);
  const { lgtm } = computer();
  undo.pop();
  expect(await lgtm('restart')).toEqual({ code: 1, said: expect.stringContaining(`Port ${port} is used by another program.`) });
}, 60_000);

test('open starts lgtm first when it is off, and it stays off after a stop', async () => {
  const { lgtm, opened } = computer();
  expect(await lgtm('open')).toEqual({ code: 0, said: 'lgtm is open in your browser.' });
  expect(opened()).toHaveLength(1);
  expect(await lgtm('stop')).toEqual({ code: 0, said: 'lgtm stops now.' });
  await expect.poll(() => lgtmAt(port)).toBe(null);
  await new Promise((resolve) => setTimeout(resolve, 2_500));
  expect(await lgtmAt(port)).toBe(null);
}, 60_000);

test('many starts at once give one lgtm, and the others end quietly', async () => {
  const { lgtm } = computer();
  const starts = ['serve', 'serve', 'serve'].map((name) => lgtm(name));
  const commands = await Promise.all([lgtm('restart'), lgtm('open')]);
  expect(commands.map(({ code }) => code)).toEqual([0, 0]);
  // The one that runs is one of the three, or the one of a command.
  const ended: { code: number | null; said: string }[] = [];
  for (const start of starts) void start.then((one) => ended.push(one));
  await expect.poll(() => ended.length, { timeout: 20_000 }).toBeGreaterThanOrEqual(2);
  for (const { code, said } of ended) expect([code, said]).toEqual([0, expect.stringContaining('lgtm is already running.')]);
  expect(await lgtmAt(port)).toBe('live');
}, 60_000);

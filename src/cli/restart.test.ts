import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import { type AddressInfo, createServer as createSilent, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { APP_HEADER, lgtmAt } from '../address.ts';
import { endOfLog } from '../start-server.ts';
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

/** As an lgtm that is too busy to answer, or one that hangs. */
async function silent(): Promise<() => Promise<unknown>> {
  const sockets: Socket[] = [];
  const server = createSilent((socket) => void sockets.push(socket.on('error', () => {})));
  await new Promise<void>((ready) => server.listen(port, '127.0.0.1', ready));
  const end = () => new Promise((closed) => (sockets.forEach((socket) => socket.destroy()), server.close(closed)));
  undo.push(end);
  return end;
}

test('an lgtm that is too busy to answer is asked to stop too', async () => {
  const end = await silent();
  let asked = 0;
  const launch = async () => (await live(), process.pid);
  expect(await restart(async () => (asked++, end()), { port, home: tmpdir(), patience: 200, launch })).toEqual({ ok: true, text: 'lgtm is live.' });
  expect(asked).toBe(1);
});

test('a restart names the process when nobody answers and it does not stop', async () => {
  await silent();
  const launched: unknown[] = [];
  const said = await restart(() => Promise.reject(new Error('no answer')), { port, home: tmpdir(), patience: 200, launch: async (command) => launched.push(command) });
  expect(said).toEqual({ ok: false, text: `lgtm did not stop, so it was not started again. Port ${port} is used by another program, or by an lgtm that hangs (process ${process.pid}). End that program first.` });
  expect(launched).toEqual([]);
});

/** As the moment in which an lgtm takes the port from its own start. */
async function resets(): Promise<() => Promise<unknown>> {
  const server = createSilent((socket) => socket.destroy());
  await new Promise<void>((ready) => server.listen(port, '127.0.0.1', ready));
  const end = () => new Promise((closed) => server.close(closed));
  undo.push(end);
  return end;
}

test('a restart beside an lgtm that still loads waits for it, and then asks it to stop', async () => {
  const end = await resets();
  let running: Server | undefined;
  setTimeout(async () => (await end(), (running = await live())), 700);
  const stop = async () => running && close(running);
  const launch = async () => (await live(), process.pid);
  expect(await restart(stop, { port, home: tmpdir(), patience: 3_000, launch })).toEqual({ ok: true, text: 'lgtm is live.' });
});

test('a command in that moment says to try again', async () => {
  await resets();
  const { home, lgtm } = computer();
  undo.pop();
  mkdirSync(home);
  writeFileSync(join(home, 'token'), 'secret-token');
  expect(await lgtm('stop')).toEqual({ code: 1, said: 'lgtm starts or stops right now. Try again in a moment.' });
});

test.skipIf(process.platform !== 'win32')('a start gives up when a program keeps the port and listens to nobody', async () => {
  const keeper = spawn('powershell.exe', ['-NoProfile', '-Command', `$s = New-Object Net.Sockets.Socket 'InterNetwork','Stream','Tcp'; $s.Bind((New-Object Net.IPEndPoint ([Net.IPAddress]::Loopback), ${port})); 'ready'; Start-Sleep 50`], { windowsHide: true });
  undo.push(() => keeper.kill());
  await once(keeper.stdout, 'data');
  const { lgtm } = computer();
  undo.pop();
  expect(await lgtm('serve')).toEqual({ code: 1, said: expect.stringContaining(`Port ${port} is used by another program`) });
}, 40_000);

test('lgtm stop does not wait for ever', async () => {
  await silent();
  const { home, lgtm } = computer();
  undo.pop();
  mkdirSync(home);
  writeFileSync(join(home, 'token'), 'secret-token');
  expect(await lgtm('stop')).toEqual({ code: 1, said: expect.stringMatching(new RegExp(`^lgtm did not answer\\. .*\\(process ${process.pid}\\)`)) });
});

test('waits for a slow start as long as its program runs', async () => {
  const launch = async () => (setTimeout(live, 700), process.pid);
  expect(await restart(async () => {}, { port, home: tmpdir(), launch })).toEqual({ ok: true, text: 'lgtm is live.' });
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

const ROOT = join(import.meta.dirname, '../..');

/** The real lgtm with a made-up home, port, page and browser. With `builds` it is a copy that builds its real page first, so the page of this folder stays. */
function computer({ builds = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'lgtm-restart-'));
  const home = join(root, "my home & 100% %TEMP% 'x'");
  const web = join(root, 'web');
  mkdirSync(web);
  writeFileSync(join(web, 'index.html'), '<title>lgtm</title>');
  let folder = ROOT;
  if (builds) {
    folder = join(root, 'copy');
    for (const name of ['package.json', 'tsconfig.json', 'vite.config.ts', 'src']) cpSync(join(ROOT, name), join(folder, name), { recursive: true, filter: (from) => !from.endsWith('node_modules') });
    symlinkSync(join(ROOT, 'node_modules'), join(folder, 'node_modules'), 'junction');
  }
  const opened = join(root, 'opened.txt');
  const browser = join(root, 'browser.mjs');
  writeFileSync(browser, `import { appendFileSync } from 'node:fs'; appendFileSync(${JSON.stringify(opened)}, process.argv[2] + '\\n');`);
  // As in a chat of Claude in a terminal of Orca.
  const env = { ...process.env, LGTM_HOME: home, LGTM_PORT: String(port), LGTM_WEB: builds ? undefined : web, LGTM_BROWSER: browser, CLAUDE_PID: String(process.pid), CLAUDECODE: '1', ORCA_TERMINAL_HANDLE: 'term-1' };
  const run = (command: string, args: string[], shell = false) => new Promise<{ code: number | null; said: string }>((resolve) => {
    const child = spawn(command, args, { cwd: folder, env, shell, windowsHide: true });
    let said = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (said += data));
    child.on('close', (code) => resolve({ code, said: said.trim() }));
  });
  const lgtm = (...args: string[]) => run(process.execPath, [join(folder, 'src/cli/main.ts'), ...args]);
  undo.push(async () => {
    await lgtm('stop');
    await expect.poll(() => lgtmAt(port)).toBe('off');
  });
  const read = (file: string) => (existsSync(file) ? readFileSync(file, 'utf8') : '');
  return { home, lgtm, npmStart: () => run('npm start', [], true), log: () => read(join(home, 'server.log')), opened: () => read(opened).split('\n').filter(Boolean), token: () => read(join(home, 'token')).trim() };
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
  // It started an hour ago and printed until now.
  const crash = `--- lgtm starts, ${new Date(Date.now() - 3_600_000).toISOString()}\nit crashed here\n`;
  writeFileSync(join(home, 'server.log'), crash);
  // A mistake in the settings stops a start, and Node prints the line.
  writeFileSync(join(home, 'settings.yaml'), 'secret-token: 1\n');
  const { code, said } = await lgtm('restart');
  expect(code).toBe(1);
  expect(said).toMatch(/^lgtm did not start\. The end of .+server\.log:\n/);
  expect(said).toContain('[token]');
  expect(said).not.toContain('secret-token');
  expect(readFileSync(join(home, 'server.log.1'), 'utf8')).toBe(crash);
  // The next try comes at once, and both stay in one file.
  await lgtm('open');
  expect(log().match(/lgtm starts, /g)).toHaveLength(2);
  expect(readFileSync(join(home, 'server.log.1'), 'utf8')).toBe(crash);
}, 60_000);

test('the end of the log is the real reason, also when a start beside it only found lgtm running', () => {
  const home = mkdtempSync(join(tmpdir(), 'lgtm-log-'));
  const line = `--- lgtm starts, ${new Date().toISOString()}\n`;
  const write = (...starts: string[]) => writeFileSync(join(home, 'server.log'), starts.map((said) => line + said).join(''));
  write('an old one\n', 'the page is broken\n', 'lgtm is already running.\n');
  expect(endOfLog(home)).toBe('the page is broken');
  // Both print into one file, so the reason can stand behind the line of the other.
  write('lgtm builds its page first.\n', 'lgtm is already running.\nthe page is broken\n');
  expect(endOfLog(home)).toContain('the page is broken');
});

test('a start says which other program has the port', async () => {
  await answers({}, port);
  const { lgtm } = computer();
  undo.pop();
  expect(await lgtm('restart')).toEqual({ code: 1, said: expect.stringContaining(`Port ${port} is used by another program (process ${process.pid}).`) });
}, 60_000);

test('open starts lgtm first when it is off, and it stays off after a stop', async () => {
  const { lgtm, opened } = computer();
  expect(await lgtm('open')).toEqual({ code: 0, said: 'lgtm is open in your browser.' });
  expect(opened()).toHaveLength(1);
  expect(await lgtm('stop')).toEqual({ code: 0, said: 'lgtm stops now.' });
  await expect.poll(() => lgtmAt(port)).toBe('off');
  await new Promise((resolve) => setTimeout(resolve, 2_500));
  expect(await lgtmAt(port)).toBe('off');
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
  // On a slow computer one of the three can run before the restart comes, which then stops it.
  for (const { code, said } of ended) expect([code, said]).toEqual([0, expect.stringMatching(/lgtm is already running\.|lgtm is running on/)]);
  expect(await lgtmAt(port)).toBe('live');
}, 60_000);

test.each(['serve', 'npm start'])('npm start and lgtm serve at once give one lgtm, when %s is first', async (first) => {
  const { lgtm, npmStart, opened, token } = computer({ builds: true });
  const starts = { serve: () => lgtm('serve'), 'npm start': npmStart };
  const [one, other] = first === 'serve' ? [starts.serve, starts['npm start']] : [starts['npm start'], starts.serve];
  const winner = one();
  // The build takes seconds, and the port answers all that time.
  await expect.poll(() => lgtmAt(port), { timeout: 20_000, interval: 20 }).toBe('starting');
  const loser = await other();
  expect(loser).toEqual({ code: 0, said: expect.stringContaining('lgtm is already running.') });
  // Two builds delete each other's files.
  expect(loser.said).not.toContain('vite');
  await expect.poll(opened, { timeout: 20_000 }).toHaveLength(1);
  expect(await lgtmAt(port)).toBe('live');
  const page = await fetch(`http://127.0.0.1:${port}/`, { headers: { authorization: `Bearer ${token()}` } });
  expect(await page.text()).toContain('<title>lgtm</title>');
  await lgtm('stop');
  expect((await winner).said).toContain('lgtm is running on');
}, 90_000);

test('a start waits while the server of another one loads and answers nobody', async () => {
  const silent = createSilent((socket) => socket.destroy());
  await new Promise<void>((ready) => silent.listen(port, '127.0.0.1', ready));
  const { lgtm } = computer();
  undo.pop();
  const said = lgtm('serve');
  await new Promise((resolve) => setTimeout(resolve, 3_000));
  await new Promise((closed) => silent.close(closed));
  await live();
  expect(await said).toEqual({ code: 0, said: 'lgtm is already running.' });
}, 60_000);

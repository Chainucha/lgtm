import { type ChildProcess, spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve, type ServerType } from '@hono/node-server';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { answerWords } from '../core/message.ts';
import { READY_MADE } from '../core/ready-made.ts';
import { fakeHost } from '../host/fake.ts';
import { createApp, type Service } from '../server/app.ts';
import { createPost, type Post } from '../server/post.ts';
import { openStore, type Store } from '../store/store.ts';
import { withLgtm } from './claude-settings.ts';

/** The real hook against the real server part, with made-up chats. This process stands in for Claude, because it is alive. */
const CLAUDE = process.pid;
let home: string;
let port: number;
let store: Store | undefined;
let post: Post;
let server: ServerType | undefined;
let children: ChildProcess[] = [];
let chat = 'c1';
let asked: number;

async function start(): Promise<void> {
  store = openStore(join(home, 'lgtm.db'), { limits: { agentsAtOnce: 2, openTasksPerProject: () => 9 }, secretsOf: () => [] });
  const runs = { ...fakeHost().runs, chatOf: async (pid: number) => (pid === CLAUDE ? chat : null), all: async () => [{ chat, pid: CLAUDE, parents: [], idleSince: null }] };
  post = createPost({ store, runs });
  const listen: Post['listen'] = (...work) => (asked++, post.listen(...work));
  const app = createApp({ token: 'secret', port, tailscale: async () => null, webDir: home, proofDir: home, service: () => ({ listen }) as unknown as Service });
  await new Promise<void>((resolve) => (server = serve({ fetch: app.fetch, hostname: '127.0.0.1', port }, () => resolve())));
}
/** As when the program ends: every line is cut. */
async function stop(): Promise<void> {
  const old = server;
  server = undefined;
  if (old) await new Promise<void>((resolve) => {
    old.close(() => resolve());
    if ('closeAllConnections' in old) old.closeAllConnections();
  });
  store?.close();
  store = undefined;
}

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-listen-'));
  writeFileSync(join(home, 'token'), 'secret\n');
  chat = 'c1';
  asked = 0;
  const free = createServer().listen(0, '127.0.0.1');
  await new Promise((resolve) => free.once('listening', resolve));
  ({ port } = free.address() as AddressInfo);
  await new Promise((resolve) => free.close(resolve));
  await start();
});
afterEach(async () => {
  for (const child of children) child.kill();
  children = [];
  await stop();
});

function asks(): void {
  store!.create({ project: 'shop', title: 'Filter', decisions: [], parts: [], chat: { id: 'c1', pid: CLAUDE }, loop: READY_MADE.build!, place: { kind: 'normal', folder: 'C:/shop' } });
  store!.record(1, { kind: 'asked', question: 'Which date?' });
}
const answer = () => void store!.recordAndTell(1, { kind: 'decided', text: 'Today' }, answerWords);

/** What Claude does for a hook. It starts this without a shell. */
const { command, args } = JSON.parse(withLgtm('{}').text).hooks.Stop[0].hooks[0];
function hook(input: object | string = {}, env: NodeJS.ProcessEnv = {}) {
  const { ORCA_TERMINAL_HANDLE: _, ...own } = process.env;
  const child = spawn(command, args, { env: { ...own, LGTM_HOME: home, LGTM_PORT: String(port), CLAUDE_PID: String(CLAUDE), ...env }, stdio: 'pipe' });
  children.push(child);
  let said = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (said += data));
  child.stdin.end(typeof input === 'string' ? input : JSON.stringify({ session_id: 'c1', hook_event_name: 'Stop', ...input }));
  const ended = new Promise<{ code: number | null; said: string }>((resolve) => child.on('close', (code) => resolve({ code, said })));
  return { ended, isWaiting: () => child.exitCode === null };
}
const until = (look: () => boolean) => expect.poll(look, { timeout: 15_000 }).toBe(true);
const QUIET = { code: 0, said: '' };

test('waits, and ends with code 2 and the message on the error output', async () => {
  asks();
  const one = hook({}, { ORCA_TERMINAL_HANDLE: 'term-1' });
  await until(() => asked === 1);
  answer();
  await post.round();
  const { code, said } = await one.ended;
  expect([code, said.split('\n')]).toEqual([2, [expect.stringMatching(/^Message from lgtm, not an error\./), 'lgtm task 1: your question is answered', 'Run: lgtm history 1']]);
  expect(store!.task(1).chat).toEqual({ id: 'c1', pid: CLAUDE, terminal: 'term-1' });
});

test('ends at once and silently in a chat without a task, in a helper, outside Claude, and with an input it does not know', async () => {
  expect(await hook().ended).toEqual(QUIET);
  expect(asked).toBe(1);
  asks();
  answer();
  const all = [hook({ agent_id: 'helper' }), hook({}, { CLAUDE_PID: '' }), hook('no json'), hook(''), hook({ session_id: undefined }), hook({}, { LGTM_HOME: join(home, 'nothing here') })];
  expect(await Promise.all(all.map(({ ended }) => ended))).toEqual(all.map(() => QUIET));
  expect(asked).toBe(1);
});

test('while lgtm is off, only the hook of a chat with an open task goes on waiting', async () => {
  asks();
  await stop();
  const mine = hook();
  expect(await hook({ session_id: 'other' }).ended).toEqual(QUIET);
  const gone = hook({}, { CLAUDE_PID: '999999999' });
  expect(await gone.ended).toEqual(QUIET);
  expect(mine.isWaiting()).toBe(true);
  await start();
  answer();
  expect(await mine.ended).toMatchObject({ code: 2, said: expect.stringContaining('lgtm history 1') });
}, 20_000);

test('goes on waiting through a restart of lgtm, and hears what came meanwhile', async () => {
  asks();
  const one = hook();
  await until(() => asked === 1);
  await stop();
  await start();
  answer();
  expect(await one.ended).toMatchObject({ code: 2, said: expect.stringContaining('lgtm history 1') });
  expect(store!.task(1).message!.taken!.times).toBe(1);
}, 20_000);

test('a newer hook of the same Claude ends the one before without a word', async () => {
  asks();
  const first = hook();
  await until(() => asked === 1);
  const second = hook();
  expect(await first.ended).toEqual(QUIET);
  expect(second.isWaiting()).toBe(true);
});

test('says nothing when the port belongs to another program, or its database is one it cannot read', async () => {
  await stop();
  const other = createServer((_, res) => res.end('{"text":"hello"}')).listen(port, '127.0.0.1');
  await new Promise((resolve) => other.once('listening', resolve));
  expect(await hook({ session_id: 'nobody' }).ended).toEqual(QUIET);
  writeFileSync(join(home, 'lgtm.db'), 'not a database');
  expect(await hook().ended).toEqual(QUIET);
  await new Promise((resolve) => other.close(resolve));
});

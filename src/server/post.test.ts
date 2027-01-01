import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { answerWords, whyUntold } from '../core/message.ts';
import { READY_MADE } from '../core/ready-made.ts';
import type { ChatRef } from '../core/task.ts';
import { claudeRuns } from '../host/claude.ts';
import { fakeHost } from '../host/fake.ts';
import { openStore, type Store } from '../store/store.ts';
import { createPost, type Post } from './post.ts';

let home: string;
let store: Store;
let orca: ReturnType<typeof fakeHost>;
let post: Post;

const connect = () => (post = createPost({ store, runs: orca.runs }));
const openAgain = () => (store = openStore(join(home, 'lgtm.db'), { limits: { agentsAtOnce: 2, openTasksPerProject: () => 9 }, secretsOf: () => [] }));
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-post-'));
  openAgain();
  orca = fakeHost();
  connect();
});
afterEach(() => {
  store.close();
  vi.useRealTimers();
});

const later = (seconds: number) => vi.useFakeTimers({ now: Date.now() + seconds * 1000, toFake: ['Date'] });
/** A task whose chat asked something. */
function asks(chat: ChatRef): number {
  const { id } = store.create({ project: 'shop', title: 'Filter', decisions: [], parts: [], chat, loop: READY_MADE.build!, place: { kind: 'normal', folder: 'C:/shop' } });
  store.record(id, { kind: 'asked', question: 'Which date?' });
  return id;
}
const answer = (id = 1, text = 'Today') => void store.recordAndTell(id, { kind: 'decided', text }, answerWords);
const message = (id = 1) => store.task(id).message!;
const settle = () => new Promise((resolve) => setImmediate(resolve));

let listeners = 0;
/** What the hook in the chat of a process does. `got` is undefined while it waits, and null when lgtm let it go. */
function listens(claude: number, { chat = orca.chatIn(claude)!, id = `l${++listeners}`, terminal = null as string | null } = {}) {
  const line = new AbortController();
  const one = { id, got: undefined as string | null | undefined, ends: () => line.abort() };
  void post.listen({ id, chat, claude, terminal }, line.signal).then((text) => (one.got = text));
  return one;
}
async function round(): Promise<void> {
  await post.round();
  await settle();
}
/** Enough rounds and time for a problem to count. */
async function longAfter(seconds = 100): Promise<void> {
  for (let i = 0; i < seconds / 10; i++) {
    later(10);
    await round();
  }
}

test('a message goes to the listener of its chat, and says who it is from, which task and what to run', async () => {
  const pid = orca.opens('t1', 'c1');
  asks({ id: 'c1', pid });
  const one = listens(pid);
  const other = listens(orca.opens('t2', 'c2'));
  await round();
  expect([one.got, other.got]).toEqual([undefined, null]);
  answer();
  await round();
  expect(one.got).toMatch(/^Message from lgtm.*task 1 "Filter"[\s\S]*lgtm task 1: your question is answered\n.*lgtm history 1$/);
  expect(message().taken).toMatchObject({ by: one.id, pid, times: 1 });
  expect(message().readAt).toBeUndefined();
});

test('a listener that connects after the message, or just as it is put, gets it at once and only once', async () => {
  const pid = orca.opens('t1', 'c1');
  asks({ id: 'c1', pid });
  answer();
  const late = listens(pid);
  await settle();
  expect(late.got).toContain('your question is answered');

  const both = listens(pid);
  store.record(1, { kind: 'asked', question: 'Which place?' });
  answer(1, 'Bangkok');
  await Promise.all([round(), round()]);
  expect(both.got).toContain('your question is answered');
  expect(message().taken!.times).toBe(1);
});

test('a message that the chat reads just as it goes out does not wake it any more', async () => {
  const pid = orca.opens('t1', 'c1');
  asks({ id: 'c1', pid });
  const one = listens(pid);
  await round();
  answer();
  const { chatOf } = orca.runs;
  let asked = 0;
  orca.runs.chatOf = async (claude) => {
    // The first look is for the listener, and the second one is just before the message goes out.
    if (++asked === 2) store.told(1, message());
    return chatOf(claude);
  };
  await round();
  expect([asked, one.got, message().taken]).toEqual([2, undefined, undefined]);
});

test('a chat without an open task has nothing to wait for, and one whose task ends is let go', async () => {
  const pid = orca.opens('t1', 'c1');
  const early = listens(pid);
  await settle();
  expect(early.got).toBeNull();
  asks({ id: 'c1', pid });
  const one = listens(pid);
  await round();
  expect(one.got).toBeUndefined();
  store.record(1, { kind: 'abandoned', why: 'no' });
  await round();
  expect(one.got).toBeNull();
});

test('the newest listener of a Claude process ends the one before, and only it gets the message', async () => {
  const pid = orca.opens('t1', 'c1');
  asks({ id: 'c1', pid });
  const [first, second] = [listens(pid), listens(pid)];
  await settle();
  expect([first.got, second.got]).toEqual([null, undefined]);
  answer();
  await round();
  expect(second.got).toContain('lgtm task 1');
});

test('after /clear a message for the old chat never lands in the new one, and the page says what to do', async () => {
  const pid = orca.opens('t1', 'c1');
  asks({ id: 'c1', pid });
  const old = listens(pid);
  orca.clears(pid, 'c2');
  answer();
  // The hook of the new chat did not run yet.
  await round();
  expect(old.got).toBeUndefined();
  const fresh = listens(pid);
  await settle();
  expect([old.got, fresh.got]).toEqual([null, null]);
  await longAfter(40);
  expect(message()).toMatchObject({ problem: 'unsure' });
  expect(message().taken).toBeUndefined();
  expect(whyUntold(store.task(1))).toContain('`lgtm here 1`');
});

test('a late hook of the old chat does not wait on beside the new one', async () => {
  const pid = orca.opens('t1', 'c1');
  asks({ id: 'c1', pid });
  orca.clears(pid, 'c2');
  const late = listens(pid, { chat: 'c1' });
  await longAfter(20);
  expect(late.got).toBeNull();
});

test('a message that was taken and not read goes out once more in the same chat, not twice in a row, and the page says what helps', async () => {
  const pid = orca.opens('t1', 'c1', Date.now());
  asks({ id: 'c1', pid });
  const first = listens(pid);
  answer();
  await round();
  expect(first.got).toContain('lgtm task 1');
  // The chat ended its turn without reading it.
  const second = listens(pid);
  await longAfter(100);
  expect(second.got).toBeUndefined();
  expect(message().problem).toBe('held');
  expect(whyUntold(store.task(1))).toBe('Your chat got the message and did not act on it. Type anything in that chat');
  await longAfter(300);
  expect(second.got).toContain('lgtm task 1');
  orca.works(pid);
  await longAfter(100);
  expect(message().problem).toBe('held');
  orca.idles(pid);
  const third = listens(pid);
  await longAfter(1200);
  expect(third.got).toBeUndefined();
  expect(message()).toMatchObject({ problem: 'held', taken: { times: 2 } });
  store.told(1, message());
  expect(message().problem).toBeUndefined();
});

test('a busy chat that has not read its message yet is no problem', async () => {
  const pid = orca.opens('t1', 'c1');
  asks({ id: 'c1', pid });
  listens(pid);
  answer();
  await longAfter(200);
  expect(message().problem).toBeUndefined();
});

test('a message that a chat took just before it closed waits for the chat to be opened again', async () => {
  const pid = orca.opens('t1', 'c1');
  asks({ id: 'c1', pid, terminal: 't1' });
  const first = listens(pid);
  answer();
  await round();
  expect(first.got).toContain('lgtm task 1');
  orca.closes(pid);
  await longAfter(40);
  expect(message().problem).toBe('closed');
  expect(whyUntold(store.task(1))).toBe('Your chat is not open. Open it with `claude --resume c1`, and lgtm tells it by itself');
  const again = orca.opens('t2', 'c1');
  const second = listens(again, { terminal: 't2' });
  await settle();
  expect(second.got).toContain('lgtm task 1');
  expect(message().problem).toBeUndefined();
  expect(store.task(1).chat).toEqual({ id: 'c1', pid: again, terminal: 't2' });
});

test('a restart of lgtm loses nothing and doubles nothing', async () => {
  const pid = orca.opens('t1', 'c1', Date.now());
  asks({ id: 'c1', pid });
  const waits = listens(pid);
  store.close();
  openAgain();
  connect();
  answer();
  // It asks again with the same id.
  const back = listens(pid, { id: waits.id });
  await round();
  expect(back.got).toContain('lgtm task 1');

  // lgtm stopped before that answer went out, so the same listener asks once more.
  connect();
  const lost = listens(pid, { id: waits.id });
  await settle();
  expect(lost.got).toContain('lgtm task 1');
  // It arrived this time. Another listener of the chat does not get it too.
  connect();
  const next = listens(pid);
  await longAfter(100);
  expect(next.got).toBeUndefined();
});

test('a chat that is idle and does not listen gets a word on the page, and a chat at work does not', async () => {
  const pid = orca.opens('t1', 'c1');
  asks({ id: 'c1', pid });
  answer();
  await longAfter(200);
  expect(message().problem).toBeUndefined();
  orca.idles(pid);
  await longAfter(40);
  expect(message().problem).toBeUndefined();
  await longAfter(60);
  expect(message().problem).toBe('not listening');
  expect(whyUntold(store.task(1))).toBe('Your chat is open and does not hear lgtm. Type anything in that chat. If that does not help, run `npm run setup` in the folder of lgtm, close the window of that chat, and then open the chat again');
  const one = listens(pid);
  await settle();
  expect(one.got).toContain('lgtm task 1');
  expect(message().problem).toBeUndefined();
});

test('a message that the chat reads while lgtm still looks why it did not hear it takes no problem any more', async () => {
  const pid = orca.opens('t1', 'c1', Date.now());
  asks({ id: 'c1', pid });
  answer();
  later(100);
  const { all } = orca.runs;
  let looks = 0;
  orca.runs.all = async () => {
    // The problem counts at the second look, and the chat reads the message during that one.
    if (++looks === 2) store.told(1, message());
    return all();
  };
  await round();
  await round();
  expect(looks).toBe(2);
  expect(message().readAt).toBeDefined();
  expect(message().problem).toBeUndefined();
});

test('a listener whose time ran out leaves its chat deaf only until the page says so', async () => {
  const pid = orca.opens('t1', 'c1', Date.now());
  asks({ id: 'c1', pid });
  const one = listens(pid);
  await round();
  one.ends();
  await settle();
  later(8 * 24 * 3600);
  answer();
  await longAfter(100);
  expect(message()).toMatchObject({ problem: 'not listening' });
  expect(message().taken).toBeUndefined();
});

test('right after a start lgtm waits for the listeners to come back before it says that a chat does not hear it', async () => {
  const pid = orca.opens('t1', 'c1', Date.now());
  asks({ id: 'c1', pid });
  answer();
  later(3600);
  connect();
  await longAfter(50);
  expect(message().problem).toBeUndefined();
  await longAfter(50);
  expect(message().problem).toBe('not listening');
});

test('a chat that is open twice is told once, in the window that gave the last command', async () => {
  const known = orca.opens('t1', 'c1');
  asks({ id: 'c1', pid: known });
  const other = orca.opens('t2', 'c1');
  const [mine, second] = [listens(known), listens(other)];
  answer();
  await round();
  expect([mine.got?.includes('lgtm task 1'), second.got]).toEqual([true, undefined]);
  expect(store.task(1).chat!.pid).toBe(known);
  await round();
  expect(second.got).toBeUndefined();
});

test('a message waits for the window of its task while that one still runs the chat, also the second time', async () => {
  const known = orca.opens('t1', 'c1');
  asks({ id: 'c1', pid: known });
  const other = listens(orca.opens('t2', 'c1'));
  answer();
  await round();
  expect(other.got).toBeUndefined();
  const mine = listens(known);
  await settle();
  expect(mine.got).toContain('lgtm task 1');
  // It took the message, did not read it, and does not listen any more.
  await longAfter(600);
  expect([other.got, store.task(1).chat!.pid, message().taken!.times]).toEqual([undefined, known, 1]);
  const again = listens(known);
  await round();
  await longAfter(300);
  expect(again.got).toContain('lgtm task 1');
  orca.closes(known);
  await round();
  expect(other.got).toContain('lgtm task 1');
});

test('a window that begins to listen takes over no task of another window that still runs the chat', async () => {
  const [one, two] = [orca.opens('t1', 'c1'), orca.opens('t2', 'c1')];
  for (const pid of [one, two]) asks({ id: 'c1', pid });
  listens(one);
  await round();
  expect(store.openTasks().map(({ id, chat }) => [id, chat!.pid]).sort()).toEqual([[1, one], [2, two]]);
});

/** The chat c1 in the processes 10 and 11, with Claude's own files. Task 1 belongs to process 10, and its message waits. */
function openTwice() {
  const config = mkdtempSync(join(tmpdir(), 'lgtm-post-claude-'));
  const file = (pid: number) => join(config, 'sessions', `${pid}.json`);
  const startedAt = Date.now() - 3_600_000;
  const running = new Map([10, 11].map((pid) => [pid, { parent: 1, name: 'claude.exe', startedAt }]));
  const saves = (pid: number) => writeFileSync(file(pid), JSON.stringify({ pid, sessionId: 'c1', cwd: tmpdir(), startedAt, status: 'idle', statusUpdatedAt: startedAt }));
  mkdirSync(join(config, 'sessions'));
  for (const pid of [10, 11]) saves(pid);
  post = createPost({ store, runs: claudeRuns({ folders: () => [config], processes: { isAlive: (pid) => running.has(pid), list: async () => running } }) });
  asks({ id: 'c1', pid: 10 });
  answer();
  return {
    saves,
    /** Claude writes the file in place, so for a moment only a part of it is there. */
    savesHalf: (pid: number) => writeFileSync(file(pid), `{"pid":${pid},"sess`),
    ends: (pid: number) => (running.delete(pid), rmSync(file(pid))),
    /** Claude ended the hard way, so its file stays, and Windows gave its number to another program. */
    givesNumberAway: (pid: number) => running.set(pid, { parent: 1, name: 'notepad.exe', startedAt: Date.now() + 60_000 }),
  };
}

test('a chat that was opened again gets its message also when another program has the number of its old process', async () => {
  openTwice().givesNumberAway(10);
  const again = listens(11, { chat: 'c1' });
  await expect.poll(() => again.got ?? '').toContain('lgtm task 1');
  expect(store.task(1).chat!.pid).toBe(11);
});

test('a half file that an ended Claude left behind does not hold its message, when another program has its number', async () => {
  const pc = openTwice();
  pc.savesHalf(10);
  pc.givesNumberAway(10);
  const again = listens(11, { chat: 'c1' });
  await expect.poll(() => again.got ?? '').toContain('lgtm task 1');
});

test('a task that a command moves while lgtm looks at the processes stays with that window', async () => {
  const [known, other, third] = ['t1', 't2', 't3'].map((terminal) => orca.opens(terminal, 'c1')) as [number, number, number];
  asks({ id: 'c1', pid: known });
  answer();
  orca.runs.isClaude = async (pid) => {
    if (pid !== known) return true;
    store.setChat(1, { id: 'c1', pid: third });
    return false;
  };
  const one = listens(other);
  await round();
  expect([one.got, store.task(1).chat!.pid]).toEqual([undefined, third]);
  store.setChat(1, { id: 'c1', pid: known });
  await round();
  expect([one.got, store.task(1).chat!.pid]).toEqual([undefined, third]);
});

test('a message and its task stay where they are while the file of their window can not be read', async () => {
  const pc = openTwice();
  pc.savesHalf(10);
  const other = listens(11, { chat: 'c1' });
  await longAfter(100);
  expect([other.got, store.task(1).chat!.pid]).toEqual([undefined, 10]);
  pc.ends(10);
  await expect.poll(async () => (await round(), other.got)).toContain('lgtm task 1');
});

test('a window whose file can not be read counts as unsure, and not as closed', async () => {
  const pc = openTwice();
  pc.savesHalf(10);
  await longAfter(100);
  await longAfter(100);
  expect(message().problem).toBe('unsure');
});

test('while the processes can not be listed, the old window counts as still there', async () => {
  const known = orca.opens('t1', 'c1');
  const other = orca.opens('t2', 'c1');
  asks({ id: 'c1', pid: known });
  answer();
  const { isClaude } = orca.runs;
  orca.runs.isClaude = async () => {
    throw new Error('no list');
  };
  const one = listens(other);
  await round();
  expect([one.got, store.task(1).chat!.pid]).toEqual([undefined, known]);
  orca.runs.isClaude = async (pid) => pid !== known && isClaude(pid);
  await round();
  expect([one.got !== undefined, store.task(1).chat!.pid]).toEqual([true, other]);
});

test('a listener waits on while the file of its own process can not be read', async () => {
  const pc = openTwice();
  pc.savesHalf(10);
  const mine = listens(10, { chat: 'c1' });
  await longAfter(100);
  expect(mine.got).toBeUndefined();
  pc.saves(10);
  await expect.poll(async () => (await round(), mine.got)).toContain('lgtm task 1');
});

test('a chat with messages for two tasks gets them one after the other', async () => {
  const pid = orca.opens('t1', 'c1');
  for (const id of [asks({ id: 'c1', pid }), asks({ id: 'c1', pid })]) answer(id);
  const first = listens(pid);
  await round();
  const second = listens(pid);
  await round();
  expect([first.got, second.got].map((text) => /lgtm task (\d)/.exec(text!)![1])).toEqual(['1', '2']);
});

test('a new answer takes the place of one that was taken, and goes out at once', async () => {
  const pid = orca.opens('t1', 'c1');
  asks({ id: 'c1', pid });
  listens(pid);
  answer();
  await round();
  later(1);
  store.record(1, { kind: 'asked', question: 'Which place?' });
  answer(1, 'Bangkok');
  const next = listens(pid);
  await round();
  expect(next.got).toContain('lgtm task 1');
});

test('a step that ended meanwhile is told to nobody', async () => {
  const pid = orca.opens('t1', 'c1');
  asks({ id: 'c1', pid });
  post.put(1, { subject: 'lgtm task 1: Do', body: 'x', run: 1 });
  const one = listens(pid);
  await round();
  expect([one.got, store.task(1).message]).toEqual([undefined, undefined]);
});

test('a listener is let go when its Claude is gone without a word', async () => {
  const pid = orca.opens('t1', 'c1');
  asks({ id: 'c1', pid });
  const one = listens(pid);
  orca.closes(pid);
  await longAfter(20);
  expect(one.got).toBeNull();
});

test('a task from before lgtm knew chats loads, and its message says how to give it one', async () => {
  asks({ id: 'c1', pid: 1 });
  store.close();
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  const { chat: _, ...body } = JSON.parse(db.prepare('SELECT body FROM tasks').get()!.body as string);
  const sent = { id: 'm1', terminal: 'old', pid: 4, at: 1 };
  db.prepare('UPDATE tasks SET body = ?').run(JSON.stringify({ ...body, terminal: 'old', message: { subject: 's', body: 'b', at: 1, sent, problem: 'no orca' } }));
  const version = db.prepare('PRAGMA user_version').get()!.user_version as number;
  db.exec(`PRAGMA user_version = ${version - 1}`);
  db.close();
  openAgain();
  connect();
  expect(whyUntold(store.task(1))).toBeNull();
  expect(whyUntold({ ...store.task(1), message: { ...message(), problem: 'no orca' as never } })).toBeNull();
  await longAfter(100);
  expect(message().problem).toBe('unsure');
  expect(whyUntold(store.task(1))).toBe("lgtm can't tell which chat works on this. Tell the right chat to run `lgtm here 1`");
});

test('callerOf gives the outer chat for one that was started inside it, with the terminal of the command', async () => {
  const outer = orca.opens('t1', 'c1');
  const inner = orca.opensInside(outer, 'inner');
  expect(await post.callerOf({ claude: inner, terminal: 't1' })).toEqual({ id: 'c1', pid: outer, terminal: 't1' });
  expect(await post.callerOf({ claude: orca.opens(null, 'c3'), terminal: null })).toEqual({ id: 'c3', pid: expect.any(Number) });
  expect(await post.callerOf({ claude: null, terminal: 't1' })).toBeNull();
});

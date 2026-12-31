import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { answerWords } from '../core/message.ts';
import { READY_MADE } from '../core/ready-made.ts';
import type { Task } from '../core/task.ts';
import { fakeHost } from '../host/fake.ts';
import { HostError } from '../host/host.ts';
import { openStore, type Store } from '../store/store.ts';
import { createPost, type Post } from './post.ts';

let store: Store;
let orca: ReturnType<typeof fakeHost>;
let post: Post;

const connect = () => (post = createPost({ store, host: orca.host, runs: orca.runs }));
beforeEach(() => {
  store = openStore(join(mkdtempSync(join(tmpdir(), 'lgtm-post-')), 'lgtm.db'), { limits: { agentsAtOnce: 2, openTasksPerProject: () => 9 }, secretsOf: () => [] });
  orca = fakeHost();
  connect();
});
afterEach(() => {
  store.close();
  vi.useRealTimers();
});

const later = (seconds: number) => vi.useFakeTimers({ now: Date.now() + seconds * 1000, toFake: ['Date'] });
/** A task whose chat asked something in the terminal `old`. */
function asks(chat?: Task['chat']): number {
  const { id } = store.create({ project: 'shop', title: 'Filter', decisions: [], parts: [], terminal: 'old', ...(chat && { chat }), loop: READY_MADE.build!, place: { kind: 'normal', folder: 'C:/shop' } });
  store.record(id, { kind: 'asked', question: 'Which date?' });
  return id;
}
const answer = (id: number) => void store.recordAndTell(id, { kind: 'decided', text: 'Today' }, answerWords);
const message = (id = 1) => store.task(id).message!;
/** A problem counts only when a second look says the same. */
const twice = async () => {
  await post.round();
  await post.round();
};
const got = () => orca.wakes.map(({ terminal }) => terminal);

test('the answer of 28 December 22:55 reaches the chat, which was opened again in a new terminal a minute before', async () => {
  const before = orca.opens('old', 'c1');
  asks({ id: 'c1', pid: before });
  orca.closes(before);
  orca.opens('new', 'c1');
  answer(1);
  await post.round();
  expect(got()).toEqual(['new']);
  expect(message().readAt).toBeUndefined();
  await post.round();
  expect(message().readAt).toBeDefined();
  expect(store.task(1)).toMatchObject({ terminal: 'new', decisions: [{ text: 'Today' }] });
  later(120);
  await post.round();
  expect(got()).toEqual(['new']);
});

test('what waited unread in a terminal goes to the next one, when the chat is opened again there', async () => {
  const before = orca.opens('old', 'c1');
  asks({ id: 'c1', pid: before });
  orca.readsNothing();
  answer(1);
  await post.round();
  orca.closes(before);
  later(30);
  await twice();
  expect([got(), message().problem]).toEqual([['old'], 'closed']);
  orca.opens('new', 'c1');
  later(30);
  await post.round();
  expect([got(), message().problem]).toEqual([['old', 'new'], undefined]);
  orca.readsNow();
  await post.round();
  expect(message().readAt).toBeDefined();
});

test.each<[string, () => Task['chat'] | undefined, string | undefined, string[]]>([
  ['it runs in one terminal', () => ({ id: 'c1', pid: orca.opens('new', 'c1') }), undefined, ['new']],
  ['it runs in two, and one gave the last command', () => (orca.opens('new', 'c1'), { id: 'c1', pid: orca.opens('second', 'c1') }), undefined, ['second']],
  ['it runs in two, and neither gave the last command', () => (orca.opens('new', 'c1'), orca.opens('second', 'c1'), { id: 'c1', pid: 7 }), 'unsure', []],
  ['it runs without a terminal, as the same process', () => (orca.opens('old', 'gone'), { id: 'c1', pid: orca.opens(null, 'c1') }), undefined, ['old']],
  ['it runs without a terminal, as another process', () => (orca.opens(null, 'c1'), { id: 'c1', pid: 7 }), 'unsure', []],
  ['it does not run, and another chat is in its terminal', () => (orca.opens('old', 'another'), { id: 'c1', pid: 7 }), 'closed', []],
  ['after /clear the same process runs another chat', () => ({ id: 'c1', pid: orca.opens('old', 'after clear') }), 'unsure', []],
  ['an older task, with one chat in its terminal', () => void orca.opens('old', 'c1'), undefined, ['old']],
  ['an older task, with no chat in its terminal', () => void orca.opens('new', 'c1'), 'unsure', []],
  ['an older task, with two chats in its terminal', () => (orca.opens('old', 'c1'), void orca.opens('old', 'c2')), 'unsure', []],
])('where a message goes: %s', async (_name, open, problem, terminals) => {
  asks(open());
  orca.readsNothing();
  answer(1);
  await twice();
  expect([message().problem, got()]).toEqual([problem, terminals]);
  if (!problem) expect(store.task(1).chat?.id).toBe('c1');
});

test('a chat that was started inside another one is never taken for it', async () => {
  const outer = orca.opens('old', 'c1');
  const inner = { chat: 'inner', pid: 999, parents: [outer, outer * 10, 1], idleSince: null };
  const { all } = orca.runs;
  orca.runs.all = async () => [inner, ...(await all())];
  asks();
  answer(1);
  await post.round();
  expect([got(), store.task(1).chat]).toEqual([['old'], { id: 'c1', pid: outer }]);
});

test('a chat that is busy keeps the message, and one that stays idle did not take it', async () => {
  const pid = orca.opens('old', 'c1');
  asks({ id: 'c1', pid });
  orca.readsNothing();
  answer(1);
  await post.round();
  later(600);
  await post.round();
  expect(message().problem).toBeUndefined();
  orca.idles(pid);
  later(30);
  await post.round();
  expect(message().problem).toBeUndefined();
  later(30);
  await post.round();
  expect(message().problem).toBe('held');
  expect(got()).toEqual(['old']);
  orca.readsNow();
  await post.round();
  expect(message()).toMatchObject({ readAt: expect.any(Number) });
  expect(message().problem).toBeUndefined();
});

test('without Orca the message waits, also over a restart of lgtm', async () => {
  asks({ id: 'c1', pid: orca.opens('old', 'c1') });
  answer(1);
  orca.breaks('Orca gave no answer');
  await twice();
  expect(message().problem).toBe('no orca');
  orca.breaks(null);
  connect();
  await post.round();
  await post.round();
  expect([got(), message().problem]).toEqual([['old'], undefined]);
  expect(message().readAt).toBeDefined();
});

test.each([['the chat ended'], ['the chat was cleared']])('a message that another chat took in the same terminal was not received: %s', async (how) => {
  const pid = orca.opens('old', 'c1');
  asks({ id: 'c1', pid });
  orca.readsNothing();
  answer(1);
  await post.round();
  if (how === 'the chat ended') {
    orca.closes(pid);
    orca.opens('old', 'another');
  } else orca.clears(pid, 'after clear');
  orca.readsNow();
  later(30);
  await twice();
  expect(message()).toMatchObject({ problem: how === 'the chat ended' ? 'closed' : 'unsure' });
  expect(message().readAt).toBeUndefined();
  orca.opens('new', 'c1');
  later(30);
  await post.round();
  orca.readsNow();
  await post.round();
  expect([got(), message().readAt !== undefined]).toEqual([['old', 'new'], true]);
});

test('one bad moment of Orca is no problem yet, and a real one goes away as soon as Orca answers', async () => {
  asks({ id: 'c1', pid: orca.opens('old', 'c1') });
  orca.readsNothing();
  answer(1);
  await post.round();
  orca.breaksReading(true);
  await post.round();
  expect(message().problem).toBeUndefined();
  orca.breaksReading(false);
  await post.round();
  expect(message().problem).toBeUndefined();
  orca.breaksReading(true);
  await twice();
  expect(message().problem).toBe('no orca');
  orca.breaksReading(false);
  await post.round();
  expect(message().problem).toBeUndefined();
});

test('a message whose sending fails, but that may have gone out, is not sent again and again', async () => {
  asks({ id: 'c1', pid: orca.opens('old', 'c1') });
  answer(1);
  let sends = 0;
  orca.host.wake = async () => {
    sends++;
    throw new HostError('Orca answered in a way lgtm does not know');
  };
  for (let i = 0; i < 200; i++) {
    later(3);
    await post.round();
  }
  expect(message()).toMatchObject({ problem: 'no orca', maybeSent: true });
  expect(sends).toBeLessThan(8);
});

test('a message that the chat reads while sending it fails is no problem any more', async () => {
  asks({ id: 'c1', pid: orca.opens('old', 'c1') });
  answer(1);
  orca.host.wake = async () => Promise.reject(new HostError('Orca answered in a way lgtm does not know'));
  await post.round();
  orca.host.wake = async () => {
    store.told(1, message());
    throw new HostError('Orca answered in a way lgtm does not know');
  };
  later(30);
  await post.round();
  expect(message().readAt).toBeDefined();
  expect(message().problem).toBeUndefined();
});

test('after a long time in which sending failed, a chat in a new terminal is told within half a minute', async () => {
  const pid = orca.opens('old', 'c1');
  asks({ id: 'c1', pid });
  answer(1);
  const { wake } = orca.host;
  orca.host.wake = async () => Promise.reject(new HostError('Orca has no open workspace'));
  for (let i = 0; i < 300; i++) {
    later(3);
    await post.round();
  }
  orca.host.wake = wake;
  orca.closes(pid);
  orca.opens('new', 'c1');
  for (let i = 0; i < 11; i++) {
    later(3);
    await post.round();
  }
  expect(got()).toEqual(['new']);
});

test('a chat whose terminal gets another name in Orca is told there too', async () => {
  const pid = orca.opens('old', 'c1');
  asks({ id: 'c1', pid });
  orca.readsNothing();
  answer(1);
  await post.round();
  orca.renames(pid, 'new name');
  later(30);
  await post.round();
  expect(got()).toEqual(['old', 'new name']);
});

test('the card does not flip while the inbox answers and the rest of Orca does not', async () => {
  asks({ id: 'c1', pid: orca.opens('old', 'c1') });
  orca.readsNothing();
  answer(1);
  await post.round();
  const { terminals } = orca.host;
  orca.host.terminals = async () => Promise.reject(new HostError('Orca gave no answer'));
  const seen: unknown[] = [];
  for (let i = 0; i < 60; i++) {
    later(3);
    await post.round();
    if (seen.at(-1) !== message().problem) seen.push(message().problem);
  }
  expect(seen).toEqual(['no orca']);
  orca.host.terminals = terminals;
  later(10);
  await post.round();
  expect(message().problem).toBeUndefined();
});

test('a new answer that comes while the older message goes out is sent too', async () => {
  asks({ id: 'c1', pid: orca.opens('old', 'c1') });
  answer(1);
  const { wake } = orca.host;
  orca.host.wake = async (...words) => {
    orca.host.wake = wake;
    later(1);
    store.record(1, { kind: 'asked', question: 'Which place?' });
    store.recordAndTell(1, { kind: 'decided', text: 'Bangkok' }, answerWords);
    return wake(...words);
  };
  await post.round();
  expect(message().sent).toBeUndefined();
  await post.round();
  await post.round();
  expect(got()).toEqual(['old', 'old']);
  expect(message().readAt).toBeDefined();
});

test('each task finds its own chat, also when two chats have the same title and folder', async () => {
  orca.lists({ terminal: 'one', title: 'Filters' }, { id: 'pane-2', terminal: 'two', title: 'Filters' });
  asks({ id: 'c2', pid: 7 });
  asks({ id: 'c1', pid: 8 });
  orca.opens('one', 'c1');
  orca.opens('two', 'c2');
  for (const id of [1, 2]) answer(id);
  await post.round();
  expect(orca.wakes.map(({ terminal, body }) => `${terminal} ${body}`).sort()).toEqual(['one Run: lgtm history 2', 'two Run: lgtm history 1']);
});

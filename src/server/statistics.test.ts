import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { quick } from '../core/loop.ts';
import { READY_MADE } from '../core/ready-made.ts';
import { NO_TOKENS } from '../core/weigh.ts';
import { openStore, type Store } from '../store/store.ts';
import { createStatistics, type StatisticsReader } from './statistics.ts';

const MINUTE = 60_000;
const everything = { project: null, days: null };
let file: string;
let store: Store;
let statistics: StatisticsReader;
beforeEach(() => {
  file = join(mkdtempSync(join(tmpdir(), 'lgtm-statistics-')), 'lgtm.db');
  store = openStore(file, { limits: { agentsAtOnce: 9, openTasksPerProject: () => 99 }, secretsOf: () => [] });
  statistics = createStatistics({ store });
});
afterEach(() => store.close());

/** A quick task that your chat worked on for 10 minutes from this minute on, and that you said yes to. */
function done(minute: number, { project = 'shop', chat = 'mine' } = {}): number {
  const { id } = store.create({ project, title: `From ${minute}`, decisions: [], parts: [], loop: quick(READY_MADE.build!), chat: { id: chat, pid: 1 }, place: { kind: 'normal', folder: 'C:/shop' } }, minute * MINUTE);
  const pass = (run: number, at: number) => store.record(id, { kind: 'passed', run, why: '', proof: [] }, at * MINUTE);
  store.record(id, { kind: 'started' }, minute * MINUTE);
  store.record(id, { kind: 'given', run: 1 }, minute * MINUTE);
  pass(1, minute + 10);
  store.record(id, { kind: 'started' }, (minute + 10) * MINUTE);
  pass(2, minute + 11);
  store.record(id, { kind: 'approved', parts: [] }, (minute + 20) * MINUTE);
  return id;
}
/** What the chat wrote, one message at each of these minutes. */
function reads(chat: string, ...minutes: number[]) {
  store.tokens.add(chat, `${chat}.jsonl`, { readTo: 1, odd: [], isCut: false, said: minutes.map((minute) => ({ ...NO_TOKENS, message: `${chat} ${minute}`, at: minute * MINUTE, model: 'claude-opus-5-6', input: 100 })) });
}
const settle = (chat: string, unread = false) => store.tokens.looked(chat, { unread, settled: () => true });
const used = async () => (await statistics.read(everything, 999 * MINUTE)).tasks.map(({ id, used }) => [id, used]);

test('the numbers come from the history, and only of tasks that ended', async () => {
  done(0);
  store.create({ project: 'shop', title: 'Open', decisions: [], parts: [], loop: READY_MADE.build!, chat: { id: 'mine', pid: 1 }, place: { kind: 'normal', folder: 'C:/shop' } }, 0);
  const { ended, open, gone, time, tasks } = await statistics.read(everything, 999 * MINUTE);
  expect({ ended, open, gone }).toEqual({ ended: { all: 1, done: 1, landed: { merged: 0, open: 0, nothing: 0, hand: 1 }, notPicked: 0 }, open: 1, gone: 0 });
  expect(time.all).toEqual({ of: 1, each: [20 * MINUTE] });
  expect(tasks).toEqual([{ id: 1, project: 'shop', title: 'From 0', isDone: true, endedAt: 20 * MINUTE, all: 20 * MINUTE, yours: 9 * MINUTE, again: 0, reviews: 0, fixes: 0, used: null }]);
});

test('what it knows of a task is read again after the task or its history changed', async () => {
  const id = done(0);
  const rows = async () => (await statistics.read(everything, 999 * MINUTE)).tasks.map(({ title, all }) => [title, all / MINUTE]);
  expect(await rows()).toEqual([['From 0', 20]]);
  const db = new DatabaseSync(file);
  db.prepare('INSERT INTO history (task_id, at, step, kind, what, went, why, proof) SELECT task_id, at + ?, step, kind, what, went, why, proof FROM history WHERE task_id = ? ORDER BY id DESC LIMIT 1').run(5 * MINUTE, id);
  expect(await rows()).toEqual([['From 0', 25]]);
  db.prepare("UPDATE tasks SET body = json_set(body, '$.title', 'Another name') WHERE id = ?").run(id);
  db.close();
  expect(await rows()).toEqual([['Another name', 25]]);
  done(100);
  expect(await rows()).toEqual([['From 100', 20], ['Another name', 25]]);
});

test('tokens count when lgtm has read all of them, and are not known before that or when some are lost', async () => {
  done(0, { chat: 'one' });
  done(100, { chat: 'two' });
  reads('one', 5, 6);
  expect(await used()).toEqual([[2, null], [1, null]]);
  settle('one');
  settle('two', true);
  expect(await used()).toEqual([[2, null], [1, 200]]);
  // A line of a chat that was read to the end can still turn out to be unreadable.
  store.tokens.add('one', 'one.jsonl', { readTo: 2, odd: [7 * MINUTE], isCut: false, said: [] });
  expect(await used()).toEqual([[2, null], [1, null]]);
});

test('every task has the same tokens here as on its own page, also when it shares a message', async () => {
  const ids = [done(0), done(5), done(300)];
  reads('mine', 2, 7, 12, 305);
  settle('mine');
  const onPage = ids.map((id) => [id, store.tokens.of(id)!.rows.reduce((sum, { input }) => sum + input, 0)]);
  expect(onPage).toEqual([[1, 150], [2, 150], [3, 100]]);
  expect((await used()).toSorted((a, b) => a[0]! - b[0]!)).toEqual(onPage);
});

test('a removed task is missing in every number, and the page says that one is gone', async () => {
  const [first, second] = [done(0), done(5)];
  reads('mine', 2, 7);
  settle('mine');
  expect(await used()).toEqual([[second, 50], [first, 150]]);
  store.inOneGo(() => store.cleaning.remove(first, 1));
  // What both shared belongs to the other one alone now.
  expect(await used()).toEqual([[second, 100]]);
  expect(await statistics.read(everything)).toMatchObject({ gone: 1, ended: { all: 1 } });
});

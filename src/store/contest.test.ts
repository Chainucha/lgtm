import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { contested } from '../core/loop.ts';
import { READY_MADE } from '../core/ready-made.ts';
import { placeInQueue, projectIsFull, takingRoom, waitsFor } from '../core/schedule.ts';
import type { NewTask, Part, Task } from '../core/task.ts';
import { openStore, type Store } from './store.ts';

let most = 3;
const limits = { agentsAtOnce: 9, openTasksPerProject: () => most };
const place = (n: number) => ({ kind: 'normal' as const, folder: `C:/shop-${n}` });
const plain: NewTask = { project: 'shop', title: 'Filter', decisions: [], parts: [], loop: READY_MADE.build!, chat: { id: 'mine', pid: 7 }, place: place(0) };
const DATABASE: Part = { id: 'p1', name: 'Add a column', risk: 'high', changesDatabase: true };
let file: string;
let store: Store;

const open = () => openStore(file, { limits, secretsOf: () => ['s3cret-word'] });
const contest = (of = 2, more: Partial<Parameters<Store['create']>[0]> = {}, ways: string[] = []) =>
  store.create({ ...plain, loop: contested(READY_MADE.build!), attempts: Array.from({ length: of }, (_, i) => ({ way: ways[i] ?? '', place: place(i + 1) })), ...more });
const pass = (id: number) => {
  const { state } = store.record(id, { kind: 'started' });
  return store.record(id, { kind: 'passed', run: state.kind === 'running' ? state.run : 0, why: 'ok', proof: [] });
};
/** Plan, Do and Check. */
const toCheck = (...ids: number[]) => ids.forEach((id) => [1, 2, 3].forEach(() => pass(id)));
const kinds = (...ids: number[]) => ids.map((id) => store.task(id).state.kind);
const waits = (id: number) => waitsFor(store.task(id), store.tasksInPlay(), limits, Date.now());

beforeEach(() => {
  most = 3;
  file = join(mkdtempSync(join(tmpdir(), 'lgtm-contest-')), 'lgtm.db');
  store = open();
});
afterEach(() => store.close());

test('a contest makes ordinary tasks with a letter, a way and a place of their own', () => {
  const first = contest(3, {}, ['', 'Use the s3cret-word table']);
  expect(first.id).toBe(1);
  const all = store.attemptsOf(2);
  expect(all.map(({ id, contest: c, place: p }) => [id, c!.letter, c!.of, p.folder])).toEqual([[1, 'A', 3, 'C:/shop-1'], [2, 'B', 3, 'C:/shop-2'], [3, 'C', 3, 'C:/shop-3']]);
  expect(all[0]!.contest!.way).toContain('smallest change');
  expect(all[1]!.contest!.way).toMatch(/^Use the .* table$/);
  expect(all[1]!.contest!.way).not.toContain('s3cret-word');
  expect(all.map(({ loop }) => loop.steps[1]!.who)).toEqual(['builder', 'builder', 'builder']);
  expect(store.history(2)[0]!.what).toBe('Task created as attempt B of 3: Filter');
  expect(store.attemptsOf(store.create(plain).id)).toHaveLength(1);
});

test('all attempts take up the room of one task, and go through a full project together', () => {
  most = 1;
  contest(3);
  expect(takingRoom('shop', store.tasksInPlay())).toHaveLength(1);
  expect(projectIsFull('shop', store.tasksInPlay(), limits)).toBe('shop already has 1 open tasks: 1');
  contest(2);
  const last = store.create(plain);
  expect(kinds(4, 5, last.id)).toEqual(['queued', 'queued', 'queued']);
  expect([4, 5, last.id].map((id) => placeInQueue(store.task(id), store.tasksInPlay()))).toEqual([1, 1, 2]);

  [1, 2, 3].forEach((id) => store.record(id, { kind: 'abandoned', why: 'no' }));
  expect(store.letIn(last.id, place(9))).toBeNull();
  expect(store.letIn(4, place(4))).not.toBeNull();
  // The project is full again, and the second attempt needs no room of its own.
  expect(store.letIn(last.id, place(9))).toBeNull();
  store.close();
  store = open();
  expect(store.letIn(5, place(5))).not.toBeNull();
  expect(store.letIn(last.id, place(9))).toBeNull();
});

test('the queue moves a contest as one', () => {
  most = 1;
  store.create(plain);
  store.create(plain);
  contest(2);
  store.sortQueue('shop', [3, 2]);
  expect([3, 4, 2].map((id) => placeInQueue(store.task(id), store.tasksInPlay()))).toEqual([1, 1, 2]);
});

test('your yes picks one attempt and ends the others, also one that still works', () => {
  contest(3);
  toCheck(1);
  pass(2);
  store.record(2, { kind: 'started' });
  store.record(1, { kind: 'approved', parts: [] });
  expect(kinds(1, 2, 3)).toEqual(['ready', 'abandoned', 'abandoned']);
  expect(store.task(1)).toMatchObject({ step: 'review', contest: { alone: true } });
  expect(store.task(2).state).toEqual({ kind: 'abandoned', why: 'You picked attempt A' });
  expect(store.history(2).at(-1)).toMatchObject({ what: 'You abandoned the task', why: 'You picked attempt A' });
});

test('a yes to one of several parts picks nothing yet', () => {
  const part = (id: string, risk: 'low' | 'high'): Part => ({ id, name: id, risk, changesDatabase: false });
  contest(2, { parts: [part('p1', 'high'), part('p2', 'low')] });
  toCheck(1, 2);
  store.record(1, { kind: 'approved', parts: ['p1'] });
  expect(kinds(1, 2)).toEqual(['your-turn', 'your-turn']);
  store.record(1, { kind: 'approved', parts: ['p2'] });
  expect(kinds(1, 2)).toEqual(['ready', 'abandoned']);
});

test('two pages that pick at once never pick two', () => {
  contest(2);
  toCheck(1, 2);
  const other = open();
  store.record(2, { kind: 'approved', parts: [] });
  expect(() => other.record(1, { kind: 'approved', parts: [] })).toThrow('abandoned');
  other.close();
  expect(kinds(1, 2)).toEqual(['abandoned', 'ready']);
});

// The child picks and dies inside the transaction, right before the line in the history of the other attempt is there.
const dyingChild = (path: string) => `
  import { openStore } from ${JSON.stringify(new URL('./store.ts', import.meta.url).href)};
  const limits = { agentsAtOnce: 9, openTasksPerProject: () => 3 };
  let reads = 0;
  const store = openStore(${JSON.stringify(path)}, { limits, secretsOf: () => (++reads === 2 ? process.kill(process.pid, 'SIGKILL') : []) });
  store.record(1, { kind: 'approved', parts: [] });`;

test('a stop between the pick and the end of the others leaves no half pick', async () => {
  contest(2);
  toCheck(1, 2);
  store.close();
  const child = spawn(process.execPath, ['--input-type=module', '-e', dyingChild(file)], { stdio: 'ignore' });
  const [code] = await new Promise<[number | null, string | null]>((resolve) => child.once('exit', (...end) => resolve(end)));
  expect(code).not.toBe(0);
  store = open();
  expect(kinds(1, 2)).toEqual(['your-turn', 'your-turn']);
  store.record(2, { kind: 'approved', parts: [] });
  expect(kinds(1, 2)).toEqual(['abandoned', 'ready']);
});

test('the last attempt that is left goes on as an ordinary task', () => {
  contest(3);
  store.record(1, { kind: 'abandoned', why: 'no' });
  expect(store.task(2).contest!.alone).toBeUndefined();
  store.record(3, { kind: 'abandoned', why: 'no' });
  expect(store.task(2).contest!.alone).toBe(true);
  expect(store.history(2).at(-1)!.what).toBe('The other attempts ended, so attempt B goes on alone');
});

test('you can pick none', () => {
  contest(2);
  const { id } = store.create({ ...plain, title: 'After it', after: [{ task: 2, why: 'uses it' }] });
  store.abandonAll(2, 'You picked none of the attempts');
  expect(kinds(1, 2, id)).toEqual(['abandoned', 'abandoned', 'ready']);
  expect([1, 2].some((one) => store.task(one).contest!.alone)).toBe(false);
  expect(waits(id)).toContain('task 2, which was abandoned');
});

test('a plan that changes the database stops, and goes on only alone', () => {
  contest(2);
  const plan = (id: number) => {
    store.record(id, { kind: 'started' });
    store.record(id, { kind: 'parts-set', parts: [DATABASE] });
    return store.record(id, { kind: 'passed', run: store.task(id).runs, why: 'ok', proof: [] });
  };
  expect(plan(1)).toMatchObject({ step: 'plan', state: { kind: 'needs-you', why: expect.stringContaining('changes the database') } });
  // Another plan brings other parts.
  expect(store.record(1, { kind: 'retried', why: 'without the database', change: true })).toMatchObject({ step: 'plan', parts: [], state: { kind: 'ready' } });
  expect(store.task(1).databaseSince).toBeUndefined();
  plan(1);
  store.record(2, { kind: 'abandoned', why: 'no' });
  expect(store.task(1)).toMatchObject({ step: 'do', state: { kind: 'ready' }, contest: { alone: true } });
});

test('a task that waits for a contest waits for the one that you pick', () => {
  contest(2);
  const { id } = store.create({ ...plain, title: 'After it', after: [{ task: 1, why: 'uses the filter' }] });
  toCheck(1, 2);
  expect(waits(id)).toBe('task 1');
  store.record(2, { kind: 'approved', parts: [] });
  expect(store.task(id)).toMatchObject({ after: [2], afterWhy: { 2: 'uses the filter' } });
  expect(waits(id)).toBe('task 2');
  pass(2);
  expect(store.task(2).state.kind).toBe('done');
  expect(waits(id)).toBeNull();
  // A link that comes later and names the other one means the same.
  const { id: late } = store.create({ ...plain, title: 'Later', after: [{ task: 1, why: 'uses the filter' }] });
  expect(store.task(late).after).toEqual([2]);
});

test('a circle through any attempt is refused, and attempts never wait for each other', () => {
  contest(2);
  const { id } = store.create({ ...plain, title: 'After it', after: [{ task: 1, why: 'uses it' }] });
  expect(() => store.record(2, { kind: 'linked', after: [{ task: id, why: 'x' }] })).toThrow(`Task ${id} already waits for task 1`);
  expect(() => store.record(2, { kind: 'linked', after: [{ task: 1, why: 'x' }] })).toThrow("can't wait for each other");
});

test('the first attempt that asks decides the commit that all begin at', () => {
  contest(2);
  expect(store.beginAt(2, 'aaa')).toBe('aaa');
  expect(store.beginAt(1, 'bbb')).toBe('aaa');
  expect(store.beginAt(store.create(plain).id, 'bbb')).toBe('bbb');
});

test('the checks of an attempt are no news for the others', () => {
  contest(2);
  const evidence = { run: 1, at: 1, version: 'v', steady: true, checks: [], shows: [] };
  store.saveEvidence(1, evidence);
  expect(store.lastEvidenceIn('shop')?.task).toBe(1);
  expect(store.lastEvidenceIn('shop', 1)).toBeNull();
  const { id } = store.create(plain);
  store.saveEvidence(id, evidence);
  expect(store.lastEvidenceIn('shop', 1)?.task).toBe(id);
});

test('tasks from the version before stay exactly as they were', () => {
  const ids = [store.create(plain).id, store.create(plain).id, store.create({ ...plain, after: [{ task: 1, why: 'uses 1' }] }).id];
  toCheck(ids[0]!);
  store.close();
  const rows = (): { tasks: unknown[]; history: unknown[]; version: number } => {
    const db = new DatabaseSync(file);
    const all = { tasks: db.prepare('SELECT * FROM tasks ORDER BY id').all(), history: db.prepare('SELECT * FROM history ORDER BY id').all(), version: db.prepare('PRAGMA user_version').get()!.user_version as number };
    db.close();
    return all;
  };
  const db = new DatabaseSync(file);
  db.exec('DROP TABLE cleared; DROP TABLE numbers; PRAGMA user_version = 18');
  db.close();
  const before = rows();
  store = open();
  const tasks: Task[] = ids.map(store.task);
  store.close();
  const after = rows();
  expect(after.version).toBe(22);
  expect({ ...after, version: 18 }).toEqual(before);
  store = open();
  expect(tasks.every(({ contest: c }) => c === undefined)).toBe(true);
  expect(store.record(ids[0]!, { kind: 'approved', parts: [] })).toMatchObject({ step: 'review', state: { kind: 'ready' } });
  expect(kinds(ids[1]!, ids[2]!)).toEqual(['ready', 'ready']);
});

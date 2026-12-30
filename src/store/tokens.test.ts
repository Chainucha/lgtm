import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { type Loop, quick } from '../core/loop.ts';
import { READY_MADE } from '../core/ready-made.ts';
import { NO_TOKENS } from '../core/weigh.ts';
import type { Said } from '../host/usage.ts';
import { openStore, type Store } from './store.ts';

const limits = { agentsAtOnce: 2, openTasksPerProject: () => 9 };
let file: string;
let store: Store;
const open = () => (store = openStore(file, { limits, secretsOf: () => [] }));
beforeEach(() => {
  file = join(mkdtempSync(join(tmpdir(), 'lgtm-tokens-')), 'lgtm.db');
  open();
});
afterEach(() => store.close());

const create = (chat = 'mine', loop: Loop = READY_MADE.build!) =>
  store.create({ project: 'shop', title: 'Filter', decisions: [], parts: [], loop, terminal: 't', chat: { id: chat, pid: 1 }, place: { kind: 'normal', folder: 'C:/shop' } }, 0).id;
const said = (message: string, at: number, more: Partial<Said> = {}): Said => ({ ...NO_TOKENS, message, at, model: 'claude-opus-5-6', output: 10, ...more });
const read = (chat: string, ...all: Said[]) => store.tokens.add(chat, `${chat}.jsonl`, { readTo: 1, said: all, oddAt: null });
/** The output of each step, which is enough to see what counted. */
const outputs = (id: number) => store.tokens.of(id)?.rows.map(({ step, who, output }) => [step, who, output]);
const agent = { id: 'a1', chat: 'agent' };
/** Your chat does a step from one time to another. */
function works(id: number, from: number, to: number) {
  const { runs } = store.record(id, { kind: 'started' }, from);
  store.record(id, { kind: 'given', run: runs }, from);
  store.record(id, { kind: 'failed', run: runs, why: '', proof: [] }, to);
}

test('the whole chat of an agent counts for its step, also what it writes after the end', () => {
  const id = create();
  store.record(id, { kind: 'started' }, 10);
  store.record(id, { kind: 'launched', run: 1, agent }, 20);
  read('agent', said('m1', 15), said('m2', 25));
  store.record(id, { kind: 'passed', run: 1, why: '', proof: [] }, 30);
  read('agent', said('m3', 31));
  expect(outputs(id)).toEqual([['plan', 'agent', 30]]);
});

test('a message counts once, with the largest number of each kind, also when several files have it', () => {
  const id = create();
  store.record(id, { kind: 'started' }, 10);
  store.record(id, { kind: 'launched', run: 1, agent }, 10);
  read('agent', said('m1', 15, { input: 4, output: 1 }), said('m1', 16, { input: 4, output: 9 }), said('m1', 17, { input: 3, output: 7 }));
  store.tokens.add('agent', 'agent/subagents/agent-x.jsonl', { readTo: 1, said: [said('m1', 15, { output: 9 }), said('m2', 18, { output: 1 })], oddAt: null });
  expect(store.tokens.of(id)?.rows).toEqual([{ ...NO_TOKENS, step: 'plan', who: 'agent', model: 'claude-opus-5-6', input: 4, output: 10 }]);
});

test('two tasks in one chat each get what it wrote during their own steps, and nothing from between', () => {
  const [one, two] = [create('mine', quick(READY_MADE.build!)), create('mine', quick(READY_MADE.build!))];
  works(one, 100, 200);
  works(two, 300, 400);
  read('mine', said('before', 99), said('a', 100), said('b', 200), said('between', 250), said('c', 300, { output: 7 }), said('after', 401));
  expect([outputs(one), outputs(two)]).toEqual([[['do', 'you', 20]], [['do', 'you', 7]]]);
});

test('what one chat wrote while it did steps of two tasks at once counts half for each', () => {
  const [one, two] = [create('mine', quick(READY_MADE.build!)), create('mine', quick(READY_MADE.build!))];
  works(one, 100, 300);
  works(two, 200, 400);
  read('mine', said('a', 150), said('both', 250), said('b', 350));
  expect([outputs(one), outputs(two)]).toEqual([[['do', 'you', 15]], [['do', 'you', 15]]]);
});

test('a chat that began as a copy of another one shares its first messages, and they count once', () => {
  const id = create('mine', quick(READY_MADE.build!));
  works(id, 100, 200);
  store.setChat(id, 't', { id: 'copy', pid: 2 }, 210);
  works(id, 300, 400);
  read('mine', said('a', 150));
  read('copy', said('a', 150), said('b', 350));
  expect(outputs(id)).toEqual([['do', 'you', 20]]);
});

test('your chat counts from when it has the step, and another chat that takes the step over counts from then', () => {
  const id = create('mine', quick(READY_MADE.build!));
  store.record(id, { kind: 'started' }, 100);
  read('mine', said('something else', 110));
  expect(store.tokens.of(id)).toBeNull();
  store.record(id, { kind: 'given', run: 1 }, 120);
  store.setChat(id, 't2', { id: 'other', pid: 2 }, 200);
  read('mine', said('a', 150), said('b', 201));
  read('other', said('c', 199), said('d', 250, { output: 3 }));
  expect(outputs(id)).toEqual([['do', 'you', 13]]);
});

test('a restart loses nothing: neither what was counted, nor where to read on, nor which chats are at work', () => {
  const id = create();
  store.record(id, { kind: 'started' }, 10);
  store.record(id, { kind: 'launched', run: 1, agent }, 10);
  store.tokens.add('agent', 'agent.jsonl', { readTo: 77, said: [said('m1', 15)], oddAt: null });
  store.close();
  open();
  expect(store.tokens.readTo('agent.jsonl')).toBe(77);
  expect(store.tokens.open()).toEqual([{ id: 1, task: id, chat: 'agent', who: 'agent', from: 10, to: null }]);
  store.heard(id, false, 20);
  expect(store.tokens.open()).toHaveLength(1);
  store.tokens.add('agent', 'agent.jsonl', { readTo: 99, said: [said('m1', 15), said('m2', 16)], oddAt: null });
  expect(outputs(id)).toEqual([['plan', 'agent', 20]]);
});

test('a task that used nothing yet has no count, and one with an unread chat is not complete', () => {
  const id = create();
  expect(store.tokens.of(id)).toBeNull();
  store.record(id, { kind: 'started' }, 10);
  store.record(id, { kind: 'launched', run: 1, agent }, 10);
  expect(store.tokens.of(id)).toBeNull();
  // It has only just begun, so nothing is missing yet.
  store.tokens.looked('agent', { unread: false, settled: () => false });
  expect(store.tokens.of(id)).toBeNull();
  store.record(id, { kind: 'passed', run: 1, why: '', proof: [] }, 30);
  store.tokens.looked('agent', { unread: false, settled: () => false });
  expect(store.tokens.of(id)).toEqual({ rows: [], missing: true });
  // Claude wrote it a moment later.
  read('agent', said('m1', 29));
  store.tokens.looked('agent', { unread: false, settled: () => true });
  expect(store.tokens.of(id)).toMatchObject({ missing: false });
  expect(store.tokens.open()).toEqual([]);
});

test('a file that could not be read, or a line that lgtm does not know, makes the count incomplete', () => {
  const id = create('mine', quick(READY_MADE.build!));
  works(id, 100, 200);
  read('mine', said('a', 150));
  const isMissing = (unread: boolean) => {
    store.tokens.looked('mine', { unread, settled: () => false });
    return store.tokens.of(id)?.missing;
  };
  expect([isMissing(true), isMissing(false)]).toEqual([true, false]);
  // An odd line outside its steps is about something else.
  store.tokens.add('mine', 'mine.jsonl', { readTo: 2, said: [], oddAt: 90 });
  expect(isMissing(false)).toBe(false);
  store.tokens.add('mine', 'mine.jsonl', { readTo: 3, said: [], oddAt: 180 });
  expect(isMissing(false)).toBe(true);
});

test('a task from before lgtm counted is never complete, and one that had not begun has no count', () => {
  const [old, fresh] = [create(), create()];
  store.record(old, { kind: 'started' }, 10);
  store.record(old, { kind: 'launched', run: 1, agent }, 10);
  store.close();
  const db = new DatabaseSync(file);
  db.exec('DROP TABLE token_spans; DROP TABLE token_messages; DROP TABLE token_files; PRAGMA user_version = 13');
  db.close();
  open();
  expect([store.tokens.of(old), store.tokens.of(fresh)]).toEqual([{ rows: [], missing: true }, null]);
  // The agent that was at work during the update counts from its first sign of life on.
  store.heard(old, false, 20);
  read('agent', said('m1', 15));
  store.tokens.looked('agent', { unread: false, settled: () => false });
  expect(store.tokens.of(old)).toMatchObject({ rows: [{ output: 10 }], missing: true });
});

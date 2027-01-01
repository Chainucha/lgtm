import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { withMerge } from '../core/loop.ts';
import type { TaskEvent } from '../core/task.ts';
import { openStore, type Store } from './store.ts';

const loop = withMerge({ adviser: false, steps: [
  { id: 'do', name: 'Do', who: 'main', hands_over: 'x', tries: 3 },
  { id: 'check', name: 'Check', who: 'lgtm', hands_over: 'x', if_fails: 'do', tries: 3 },
  { id: 'review', name: 'You check', who: 'you', hands_over: 'x', if_fails: 'do', tries: 3 },
] });
/** When the lesson was learned. The times in these tests are small numbers, so it is clear what came first. */
const LEARNED = 10;
let store: Store;

const lesson = () => store.lessons.all().find(({ id }) => id === 1)!;
const uses = () => store.lessons.uses().get(1);

/** A task with its own clock. Each thing that happens to it takes one tick. */
function newTask(start = LEARNED) {
  const { id } = store.create({ project: 'shop', title: 'Filter', decisions: [], parts: [], loop, chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: 'f' } }, 0);
  let at = start;
  const record = (event: TaskEvent) => store.record(id, event, ++at);
  const run = () => store.task(id).runs;
  const pass = () => {
    record({ kind: 'started' });
    record({ kind: 'passed', run: run(), why: '', proof: [] });
  };
  return {
    id,
    record,
    pass,
    getsLesson() {
      record({ kind: 'started' });
      store.lessons.given({ task: id, run: run(), step: store.task(id).step }, [lesson()], ++at);
    },
    ends: (kind: 'passed' | 'failed' | 'broke' | 'misnamed') => record({ kind, run: run(), why: 'why', proof: [] }),
    toReview() {
      while (store.task(id).state.kind !== 'your-turn') pass();
    },
  };
}

beforeEach(() => {
  store = openStore(join(mkdtempSync(join(tmpdir(), 'lgtm-lessons-')), 'lgtm.db'), { limits: { agentsAtOnce: 9, openTasksPerProject: () => 9 }, secretsOf: () => [] });
  const teacher = newTask(0);
  store.lessons.learned([store.task(teacher.id)], { lessons: [{ kind: 'avoid', text: 'Count too early', cause: null, task: teacher.id, line: null }], changes: [] }, LEARNED);
});
afterEach(() => store.close());

test('a lesson that no task got has no count', () => {
  newTask().pass();
  expect(uses()).toBeUndefined();
});

test('a task counts once for a lesson, however many of its steps got it', () => {
  const [one, other] = [newTask(), newTask()];
  one.getsLesson();
  one.ends('passed');
  one.pass();
  one.record({ kind: 'changes-requested', why: 'smaller' });
  one.getsLesson();
  one.ends('failed');
  one.getsLesson();
  other.getsLesson();
  expect(uses()).toEqual({ tasks: 2, reworked: 1 });
});

test('a lesson that was deleted while its agent was starting is left out, and the others still count', () => {
  const task = newTask();
  store.lessons.learned([store.task(task.id)], { lessons: [{ kind: 'keep', text: 'Filter first', cause: null, task: task.id, line: null }], changes: [] }, LEARNED);
  const both = store.lessons.all();
  store.inOneGo(() => store.lessons.drop(1));
  store.lessons.given({ task: task.id, run: 1, step: 'do' }, both, LEARNED + 1);
  expect([...store.lessons.uses()]).toEqual([[2, { tasks: 1, reworked: 0 }]]);
});

test('a failed step after the lesson was given counts as rework', () => {
  const task = newTask();
  task.getsLesson();
  expect(uses()).toEqual({ tasks: 1, reworked: 0 });
  task.ends('passed');
  task.record({ kind: 'started' });
  task.ends('failed');
  expect(uses()).toEqual({ tasks: 1, reworked: 1 });
});

test('changes you asked for after the lesson was given count as rework', () => {
  const task = newTask();
  task.getsLesson();
  task.ends('passed');
  task.toReview();
  expect(uses()).toEqual({ tasks: 1, reworked: 0 });
  task.record({ kind: 'changes-requested', why: 'smaller' });
  expect(uses()).toEqual({ tasks: 1, reworked: 1 });
});

test('trouble from before the lesson was given is no rework', () => {
  const task = newTask();
  task.record({ kind: 'started' });
  task.ends('failed');
  task.getsLesson();
  task.ends('passed');
  expect(uses()).toEqual({ tasks: 1, reworked: 0 });
});

test('a merge that the main branch overtook is no rework, and work that comes back from the merge is', () => {
  const task = newTask();
  task.getsLesson();
  task.ends('passed');
  task.toReview();
  task.record({ kind: 'approved', parts: [] });
  task.pass();
  expect(store.task(task.id).step).toBe('lgtm:merge');
  task.record({ kind: 'started' });
  task.record({ kind: 'overtaken', run: store.task(task.id).runs, why: 'why' });
  expect(uses()).toEqual({ tasks: 1, reworked: 0 });
  expect(store.task(task.id).step).toBe('lgtm:together');
  task.pass();
  task.record({ kind: 'started' });
  task.record({ kind: 'failed', run: store.task(task.id).runs, why: 'a check on GitHub failed', proof: [], change: true });
  expect(store.task(task.id).step).toBe('do');
  expect(uses()).toEqual({ tasks: 1, reworked: 1 });
});

test('a program that failed, a usage limit, a wrong test name, a failed copy and an abandoned task are no rework', () => {
  const [broke, limited, misnamed, noCopy] = [newTask(), newTask(), newTask(), newTask()];
  for (const task of [broke, limited, misnamed, noCopy]) task.getsLesson();
  broke.ends('broke');
  limited.record({ kind: 'limit-hit', run: 1, until: 99 });
  misnamed.ends('passed');
  misnamed.record({ kind: 'started' });
  misnamed.ends('misnamed');
  noCopy.ends('passed');
  noCopy.record({ kind: 'place-failed', why: 'why' });
  noCopy.record({ kind: 'abandoned', why: 'why' });
  expect([broke, limited, misnamed, noCopy].map(({ id }) => store.history(id).at(-1)!.kind)).toEqual(['broke', 'limit-hit', 'misnamed', 'abandoned']);
  expect(uses()).toEqual({ tasks: 4, reworked: 0 });
});

test('a corrected lesson has new words, so its count starts again', () => {
  const task = newTask();
  task.getsLesson();
  task.ends('failed');
  expect(uses()).toEqual({ tasks: 1, reworked: 1 });
  store.lessons.learned([store.task(1)], { lessons: [], changes: [{ lesson: 1, text: 'Count before the filter ran', cause: null, task: 1, line: null }] }, 100);
  expect(uses()).toBeUndefined();
  const later = newTask(100);
  later.getsLesson();
  expect(uses()).toEqual({ tasks: 1, reworked: 0 });
});

test('the counts of a lesson stay as numbers when the tasks that got it are let go, and a correction begins them again', () => {
  const [good, bad] = [newTask(), newTask()];
  good.getsLesson();
  bad.getsLesson();
  bad.ends('failed');
  expect(uses()).toEqual({ tasks: 2, reworked: 1 });
  store.lessons.letGo(bad.id);
  expect(uses()).toEqual({ tasks: 2, reworked: 1 });
  store.lessons.letGo(good.id);
  // Nothing is counted twice when lgtm stopped in between and does it again.
  store.lessons.letGo(good.id);
  expect(uses()).toEqual({ tasks: 2, reworked: 1 });
  newTask().getsLesson();
  expect(uses()).toEqual({ tasks: 3, reworked: 1 });
  store.lessons.learned([store.task(1)], { lessons: [], changes: [{ lesson: 1, text: 'In other words', cause: null, task: 1, line: null }] }, 1_000);
  expect(uses()).toBeUndefined();
});

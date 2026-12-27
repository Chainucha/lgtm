import { expect, test } from 'vitest';
import { quick } from './loop.ts';
import { type HistoryRow, pathOf } from './path.ts';
import { READY_MADE } from './ready-made.ts';
import { apply, createTask, describe, isOpen, type TaskEvent } from './task.ts';
import { timesOf } from './times.ts';

const MINUTE = 60_000;
const start: TaskEvent = { kind: 'started' };
const yes: TaskEvent = { kind: 'approved', parts: [] };
const again: TaskEvent = { kind: 'changes-requested', why: 'more room' };
const retry: TaskEvent = { kind: 'retried', why: '' };
const ask: TaskEvent = { kind: 'asked', question: 'Which date?' };
const answer: TaskEvent = { kind: 'decided', text: 'Today' };

/** Plays a task, each event at its minute, and tells the times in minutes. */
function timesAt(events: [minute: number, TaskEvent | 'passed' | 'failed' | 'broke'][], now: number) {
  let task = createTask(1, { project: 'shop', title: 'Filter', decisions: [], parts: [], loop: quick(READY_MADE.build!), terminal: 't', place: { kind: 'normal', folder: 'C:/shop' } }, 0);
  const history: HistoryRow[] = [{ at: 0, kind: 'created', step: task.step, what: 'Task created: Filter', went: null, why: '', proof: [] }];
  for (const [minute, one] of events) {
    const event: TaskEvent = typeof one === 'string' ? { kind: one, run: task.runs, why: '', proof: [] } : one;
    const after = apply(task, event, minute * MINUTE);
    const line = describe(task, event, after);
    if (line) history.push({ ...line, at: minute * MINUTE, kind: event.kind });
    task = after;
  }
  const times = timesOf(task.loop, history, pathOf(task, history, 'now'), { open: isOpen(task), stopped: task.state.kind === 'needs-you' }, now * MINUTE);
  return { all: times.all / MINUTE, you: times.you / MINUTE, lgtm: times.lgtm / MINUTE, looks: times.looks };
}

test('a finished task stops counting, and each look counts', () => {
  const events: Parameters<typeof timesAt>[0] = [[0, start], [10, 'passed'], [10, start], [12, 'passed'], [42, again], [42, start], [50, 'passed'], [50, start], [53, 'passed'], [60, yes]];
  expect(timesAt(events, 999)).toEqual({ all: 60, you: 37, lgtm: 5, looks: 2 });
});

test('a task that is ready for you counts until now', () => {
  expect(timesAt([[0, start], [10, 'passed'], [10, start], [12, 'passed']], 30)).toEqual({ all: 30, you: 18, lgtm: 2, looks: 1 });
});

test('a question counts until its answer, also when two were asked', () => {
  expect(timesAt([[0, start], [5, ask], [15, answer], [20, 'passed']], 20)).toMatchObject({ you: 10 });
  expect(timesAt([[0, start], [5, ask], [8, { ...ask, question: 'And which place?' }], [15, answer]], 20)).toMatchObject({ you: 10 });
});

test('a stop counts until you try again, a failure that lgtm repeats does not', () => {
  const failsTwice: Parameters<typeof timesAt>[0] = [[0, start], [1, 'passed'], [1, start], [2, 'failed'], [2, start], [3, 'passed'], [3, start], [4, 'failed']];
  expect(timesAt(failsTwice, 24)).toMatchObject({ you: 20 });
  const breaksTwice: Parameters<typeof timesAt>[0] = [[0, start], [1, 'broke'], [2, start], [3, 'broke']];
  expect(timesAt(breaksTwice, 23)).toMatchObject({ you: 20 });
  expect(timesAt([...failsTwice, [14, answer], [24, retry], [24, start]], 30)).toMatchObject({ you: 20 });
});

test('a choice about what a review found counts until you make it', () => {
  const history: HistoryRow[] = [
    { at: 0, kind: 'created', step: 'do', what: '', went: null, why: '', proof: [] },
    { at: 1 * MINUTE, kind: 'started', step: 'review', what: '', went: null, why: '', proof: [] },
    { at: 5 * MINUTE, kind: 'remarked', step: 'review', what: '', went: 'well', why: '', proof: [] },
  ];
  const timesOn = (more: HistoryRow[]) => timesOf(READY_MADE.build!, [...history, ...more], [], { open: true, stopped: false }, 40 * MINUTE).you / MINUTE;
  expect(timesOn([])).toBe(35);
  expect(timesOn([{ at: 9 * MINUTE, kind: 'went-on', step: 'review', what: '', went: null, why: '', proof: [] }])).toBe(4);
  expect(timesOn([{ at: 8 * MINUTE, kind: 'changes-requested', step: 'review', what: '', went: 'badly', why: '', proof: [] }])).toBe(3);
});

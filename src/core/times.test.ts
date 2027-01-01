import { expect, test } from 'vitest';
import type { Landing } from './landing.ts';
import { quick, withMerge } from './loop.ts';
import { type HistoryRow, pathOf } from './path.ts';
import type { Place } from './place.ts';
import { READY_MADE } from './ready-made.ts';
import { apply, createTask, describe, isOpen, type TaskEvent, waitsForAnswer } from './task.ts';
import { sumOf, type Times, timesOf } from './times.ts';

const MINUTE = 60_000;
const start: TaskEvent = { kind: 'started' };
const yes: TaskEvent = { kind: 'approved', parts: [] };
const again: TaskEvent = { kind: 'changes-requested', why: 'more room' };
const retry: TaskEvent = { kind: 'retried', why: '' };
const ask: TaskEvent = { kind: 'asked', question: 'Which date?' };
const answer: TaskEvent = { kind: 'decided', text: 'Today' };

type Events = [minute: number, TaskEvent | 'passed' | 'failed' | 'broke'][];
type Row = Partial<Record<'agent' | 'checks' | 'you' | 'waits', number>>;

/** Each row in minutes, without the parts that took nothing. The parts of all rows are the whole time, to the ms. */
function inMinutes(times: Times) {
  expect(times.steps.reduce((sum, { agent, checks, you, waits }) => sum + agent + checks + you + waits, 0)).toBe(times.all);
  const steps = Object.fromEntries(times.steps.map(({ step, ...parts }): [string, Row] => [step, Object.fromEntries(Object.entries(parts).flatMap(([part, ms]) => (ms ? [[part, ms / MINUTE]] : [])))]));
  return { all: times.all / MINUTE, you: sumOf(times, 'you') / MINUTE, lgtm: sumOf(times, 'checks') / MINUTE, looks: times.looks, steps };
}

/** Plays a task, each event at its minute, and tells the times in minutes. An `old` history has lines without a kind. */
function timesAt(events: Events, now: number, { old = false, landing = null as Landing | null, team = READY_MADE.build!, loop = withMerge(quick(team), landing), place = { kind: 'normal', folder: 'C:/shop' } as Place } = {}) {
  let task = createTask(1, { project: 'shop', title: 'Filter', decisions: [], parts: [], loop, chat: { id: 'mine', pid: 7 }, place }, 0);
  const history: HistoryRow[] = [{ at: 0, kind: 'created', step: task.step, what: 'Task created: Filter', went: null, why: '', proof: [] }];
  for (const [minute, one] of events) {
    const event: TaskEvent = typeof one === 'string' ? { kind: one, run: task.runs, why: '', proof: [] } : one;
    const after = apply(task, event, minute * MINUTE);
    const line = describe(task, event, after);
    if (line) history.push({ ...line, at: minute * MINUTE, kind: event.kind });
    task = after;
  }
  const lines = old ? history.map((line) => ({ ...line, kind: null })) : history;
  return inMinutes(timesOf(task.loop, lines, pathOf(task, lines, 'now'), { open: isOpen(task), stopped: task.state.kind === 'needs-you', asking: waitsForAnswer(task) }, now * MINUTE));
}

/** A quick loop has no plan, so this task is at Do, then Check, then your check. */
const done: Events = [[0, start], [10, 'passed'], [10, start], [12, 'passed'], [42, again], [42, start], [50, 'passed'], [50, start], [53, 'passed'], [60, yes]];

test('a finished task stops counting, and each look counts', () => {
  expect(timesAt(done, 999)).toMatchObject({ all: 60, you: 37, lgtm: 5, looks: 2 });
});

test('a stop at the limit of tokens is your time, until you raise it or ask for another try', () => {
  const over: TaskEvent = { kind: 'over-limit', used: 2, limit: 1 };
  for (const goesOn of [{ kind: 'one-more-step' }, { kind: 'limit-set', limit: null }, { kind: 'limit-lifted', limit: null }] satisfies TaskEvent[]) {
    const stopped: Events = [[0, start], [10, 'passed'], [10, start], [12, 'failed'], [15, over]];
    expect(timesAt([...stopped, [45, goesOn]], 47).steps.do).toEqual({ agent: 10, waits: 5, you: 30 });
    expect(timesAt(stopped, 47).steps.do).toEqual({ agent: 10, waits: 3, you: 32 });
  }
});

test('a step done twice is one row, in the order of the loop', () => {
  const { steps } = timesAt(done, 999);
  expect(Object.keys(steps)).toEqual(['do', 'check', 'you']);
  expect(steps).toEqual({ do: { agent: 18 }, check: { checks: 5 }, you: { you: 37 } });
});

test('a task that is ready for you counts until now', () => {
  expect(timesAt([[0, start], [10, 'passed'], [10, start], [12, 'passed']], 30)).toMatchObject({ all: 30, you: 18, lgtm: 2, looks: 1 });
});

test('a question counts until its answer, also when two were asked', () => {
  expect(timesAt([[0, start], [5, ask], [15, answer], [20, 'passed']], 20)).toMatchObject({ you: 10 });
  expect(timesAt([[0, start], [5, ask], [8, { ...ask, question: 'And which place?' }], [15, answer]], 20)).toMatchObject({ you: 10 });
});

test('a question that nobody answered ends when your chat went on without the answer', () => {
  expect(timesAt([[0, start], [5, ask], [20, 'passed'], [20, start], [90, 'passed'], [100, yes]], 100).steps).toEqual({ do: { agent: 5, you: 15 }, check: { checks: 70 }, you: { you: 10 } });
});

test('a question that your chat asked during the plan is your time from the start of Do', () => {
  const asks: Events = [[0, start], [5, ask], [20, 'passed'], [30, start], [630, answer], [640, 'passed']];
  expect(timesAt(asks, 640, { loop: withMerge(READY_MADE.build!) }).steps).toEqual({ plan: { agent: 20 }, do: { waits: 10, agent: 10, you: 600 } });
});

test('a question that your chat asked before its copy could be made stays open until its turn', () => {
  const events: Events = [[5, ask], [21, { kind: 'place-failed', why: 'no room' }], [31, retry], [31, { kind: 'place-ready' }], [32, start], [632, answer], [640, 'passed']];
  expect(timesAt(events, 640, { place: { kind: 'copy', folder: 'C:/copy', branch: 'lgtm/1', address: '1.localhost', firstPort: 4600 } }).steps.do).toEqual({ waits: 22, agent: 8, you: 610 });
});

test('a question that your chat never heard the answer to does not count in its next try', () => {
  const events: Events = [[0, start], [5, ask], [20, 'passed'], [20, start], [22, 'failed'], [22, start], [62, 'passed']];
  expect(timesAt(events, 62).steps.do).toEqual({ agent: 45, you: 15 });
});

test('a question of an agent counts until you answer it, and other words of yours do not end that', () => {
  const asks: Events = [[0, start], [1, { kind: 'launched', run: 1, agent: { id: 'a1', chat: 'c1' } }], [5, { kind: 'agent-asked', run: 1, questions: [{ question: 'Which date?' }] }], [8, answer]];
  expect(timesAt([...asks, [15, { kind: 'answered', question: 1, text: 'Today' }]], 20, { team: READY_MADE.research! })).toMatchObject({ you: 10 });
});

test('an agent that asked several things waits until you answered the last one', () => {
  const question = (text: string) => ({ question: text });
  const asks = (...more: Events): Events => [[0, start], [1, { kind: 'launched', run: 1, agent: { id: 'a1', chat: 'c1' } }], [5, { kind: 'agent-asked', run: 1, questions: [question('Which date?'), question('Which place?')] }], [10, { kind: 'answered', question: 1, text: 'Today' }], ...more];
  const both = asks([70, { kind: 'answered', question: 2, text: 'Here' }]);
  const research = { team: READY_MADE.research! };
  expect(timesAt([...both, [75, 'passed']], 75, research).steps.do).toEqual({ agent: 10, you: 65 });
  expect(timesAt(both, 80, research).steps.do).toEqual({ agent: 15, you: 65 });
  expect(timesAt(asks(), 40, research).steps.do).toEqual({ agent: 5, you: 35 });
  // What it asks later is a wait of its own.
  const later: Events = [[80, { kind: 'given', run: 1, heard: 2 }], [90, { kind: 'agent-asked', run: 1, questions: [question('Which colour?')] }], [95, { kind: 'answered', question: 3, text: 'Green' }], [99, 'passed']];
  expect(timesAt([...both, ...later], 99, research).steps.do).toEqual({ agent: 29, you: 70 });
});

test('a question of an agent ends with its try, so the next one works', () => {
  const asks: Events = [[0, start], [1, { kind: 'launched', run: 1, agent: { id: 'a1', chat: 'c1' } }], [5, { kind: 'agent-asked', run: 1, questions: [{ question: 'Which date?' }] }]];
  expect(timesAt([...asks, [8, 'broke'], [9, start], [49, 'passed']], 49, { team: READY_MADE.research! }).steps.do).toEqual({ agent: 45, you: 3, waits: 1 });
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
  const timesOn = (more: HistoryRow[]) => inMinutes(timesOf(READY_MADE.build!, [...history, ...more], [], { open: true, stopped: false, asking: false }, 40 * MINUTE)).you;
  expect(timesOn([])).toBe(35);
  expect(timesOn([{ at: 9 * MINUTE, kind: 'went-on', step: 'review', what: '', went: null, why: '', proof: [] }])).toBe(4);
  expect(timesOn([{ at: 8 * MINUTE, kind: 'changes-requested', step: 'review', what: '', went: 'badly', why: '', proof: [] }])).toBe(3);
});

test('a question during Do is your time on Do', () => {
  expect(timesAt([[0, start], [5, ask], [15, answer], [20, 'passed']], 20).steps).toEqual({ do: { agent: 10, you: 10 } });
});

test('a night in your check is all yours', () => {
  expect(timesAt([[0, start], [10, 'passed'], [10, start], [12, 'passed'], [732, yes]], 999).steps).toEqual({ do: { agent: 10 }, check: { checks: 2 }, you: { you: 720 } });
});

test('a stop is your time on the step that stopped, and the new try goes on', () => {
  const events: Events = [[0, start], [1, 'passed'], [1, start], [2, 'failed'], [2, start], [3, 'passed'], [3, start], [4, 'failed'], [24, retry], [25, start]];
  expect(timesAt(events, 30).steps).toEqual({ do: { agent: 7, waits: 1 }, check: { checks: 2, you: 20 } });
});

test('a task you leave at your check counted your time there', () => {
  expect(timesAt([[0, start], [1, 'passed'], [1, start], [2, 'passed'], [12, { kind: 'abandoned', why: '' }]], 99).steps).toMatchObject({ you: { you: 10 } });
});

test('a stopped task that you give up counted its stop as yours', () => {
  expect(timesAt([[0, start], [1, 'broke'], [2, start], [3, 'broke'], [23, { kind: 'abandoned', why: '' }]], 99).steps).toEqual({ do: { agent: 2, waits: 1, you: 20 } });
});

test('nobody works while the task waits for another task, or for a second try', () => {
  const events: Events = [[0, { kind: 'linked', after: [{ task: 2, why: 'uses it' }] }], [20, start], [25, 'broke'], [26, start], [30, 'passed'], [37, start]];
  expect(timesAt(events, 40).steps).toEqual({ do: { agent: 9, waits: 21 }, check: { checks: 3, waits: 7 } });
});

test('a task that still runs counts its step until now', () => {
  expect(timesAt([[0, start]], 8).steps).toEqual({ do: { agent: 8 } });
  expect(timesAt([[0, start], [3, 'passed']], 8).steps).toEqual({ do: { agent: 3 }, check: { waits: 5 } });
});

test('old lines without a kind give the same times', () => {
  expect(timesAt(done, 999, { old: true })).toEqual(timesAt(done, 999));
  const stopped: Events = [[0, start], [1, 'passed'], [1, start], [2, 'failed'], [2, start], [3, 'passed'], [5, start], [6, 'failed'], [26, retry], [26, start]];
  expect(timesAt(stopped, 30, { old: true })).toEqual(timesAt(stopped, 30));
});

test('what lgtm writes down after the end took no time of the task', () => {
  for (const after of ['mate-cleaned', 'went-out'] as const) {
    const history: HistoryRow[] = ([[0, 'created'], [1, 'started'], [5, 'abandoned'], [700, after]] as const).map(([at, kind]) => ({ at: at * MINUTE, kind, step: 'do', what: '', went: null, why: '', proof: [] }));
    expect(inMinutes(timesOf(READY_MADE.build!, history, [], { open: false, stopped: false, asking: false }, 999 * MINUTE)).all).toBe(5);
  }
});

test('waiting for your merge on GitHub is your time, and waiting for its checks is nobody\'s', () => {
  const events = (asks: boolean): Events => [
    [0, start], [10, 'passed'], [10, start], [12, 'passed'], [20, yes], [20, start], [25, { kind: 'passed', run: 3, why: '', proof: [], testedCommit: 't' }], [25, start],
    [26, { kind: 'sent-away', run: 4, did: 'open', says: 'waits', asks }], [56, { kind: 'passed', run: 4, why: '', proof: [] }],
  ];
  expect(timesAt(events(true), 99, { landing: { kind: 'pull-request', then: 'you', how: 'merge' } }).steps['lgtm:merge']).toEqual({ checks: 1, you: 30 });
  expect(timesAt(events(false), 99, { landing: { kind: 'pull-request', then: 'checks', how: 'merge' } }).steps['lgtm:merge']).toEqual({ checks: 1, waits: 30 });
});

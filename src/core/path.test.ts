import { expect, test } from 'vitest';
import { quick, withMerge } from './loop.ts';
import { type Go, type HistoryRow, pathOf } from './path.ts';
import { READY_MADE } from './ready-made.ts';
import { apply, createTask, describe, type Part, type Task, type TaskEvent } from './task.ts';

const MINUTE = 60_000;
const low: Part = { id: 'p1', name: 'button', risk: 'low', changesDatabase: false };
const high: Part = { id: 'p2', name: 'login', risk: 'high', changesDatabase: false };

const start: TaskEvent = { kind: 'started' };
const approve = (...parts: string[]): TaskEvent => ({ kind: 'approved', parts });
const again: TaskEvent = { kind: 'changes-requested', why: 'more room' };
const retry: TaskEvent = { kind: 'retried', why: '' };
type Result = 'passed' | 'failed';

/** Plays a task one minute per event and keeps its history as the store does. A result belongs to the last start. */
function play(events: (TaskEvent | Result)[], { parts = [] as Part[], loop = quick(READY_MADE.build!) } = {}) {
  let task = createTask(1, { project: 'shop', title: 'Filter', decisions: [], parts, loop, chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: 'C:/shop' } }, 0);
  const history: HistoryRow[] = [{ at: 0, kind: 'created', step: task.step, what: 'Task created: Filter', went: null, why: '', proof: [] }];
  events.forEach((one, i) => {
    const at = (i + 1) * MINUTE;
    const event: TaskEvent = typeof one === 'string' ? { kind: one, run: task.runs, why: `${one}!`, proof: ['log'] } : one;
    const after = apply(task, event, at);
    const line = describe(task, event, after);
    if (line) history.push({ ...line, at, kind: event.kind });
    task = after;
  });
  return { task, history };
}
const short = (go: Go) => [go.step, go.went, go.from / MINUTE, ...('tryNo' in go ? [go.tryNo] : []), ...('back' in go ? [go.back] : [])].join(' ');
const goesOf = ({ task, history }: { task: Task; history: HistoryRow[] }) => pathOf(task, history, 'now').flatMap(({ go }) => (go ? [short(go)] : []));

const cases: [string, ReturnType<typeof play>, string[]][] = [
  ['a failed check goes back to Do', play([start, 'passed', start, 'failed', start, 'passed', start, 'passed']),
    ['do passed 1', 'check failed 3 1 do', 'do passed 5', 'check passed 7', 'you now 8']],
  ['changes you asked for go back to Do, and tries count from one again', play([start, 'passed', start, 'failed', start, 'passed', start, 'passed', again, start, 'passed', start, 'failed']),
    ['do passed 1', 'check failed 3 1 do', 'do passed 5', 'check passed 7', 'you sent back 8 do', 'do passed 10', 'check failed 12 1 do', 'do now 13']],
  ['a stopped task went nowhere', play([start, 'passed', start, 'failed', start, 'passed', start, 'failed']),
    ['do passed 1', 'check failed 3 1 do', 'do passed 5', 'check failed 7 2 ', 'check now 8']],
  ['another try of a stopped task goes back too', play([start, 'passed', start, 'failed', start, 'passed', start, 'failed', { kind: 'advice-asked' }, retry, start]),
    ['do passed 1', 'check failed 3 1 do', 'do passed 5', 'check failed 7 2 do', 'do now 11']],
  ['a step without a way back is tried again itself', play([start, 'failed', start]), ['do failed 1 1 ', 'do now 3']],
  ['a step with the id "constructor" counts its tries from one', play([start, 'failed'], { loop: { ...quick(READY_MADE.build!), steps: quick(READY_MADE.build!).steps.map((step, i) => (i ? step : { ...step, id: 'constructor' })) } }),
    ['constructor failed 1 1 ', 'constructor now 2']],
  ['your step ends with the last yes', play([start, 'passed', start, 'passed', approve('p1'), approve('p2')], { parts: [low, high] }),
    ['do passed 1', 'check passed 3', 'you passed 4', 'you now 6']],
  ['one of two approvals is not the end of your step', play([start, 'passed', start, 'passed', approve('p1')], { parts: [low, high] }),
    ['do passed 1', 'check passed 3', 'you now 4']],
  ['your yes starts the review', play([start, 'passed', start, 'passed', start, 'passed', approve(), start], { loop: READY_MADE.build! }),
    ['plan passed 1', 'do passed 3', 'check passed 5', 'you passed 6', 'review now 8']],
  ['a usage limit is no failed try', play([start, 'passed', start, { kind: 'limit-hit', run: 2, until: 0 }, start, 'failed', start]),
    ['do passed 1', 'check failed 5 1 do', 'do now 7']],
  ['a pause begins when the limit is hit', play([start, { kind: 'limit-hit', run: 1, until: 0 }]), ['do now 2']],
  ['a folder that could not be made is no failed try', play([{ kind: 'place-failed', why: 'disk full' }, retry, start]), ['do now 3']],
  ['an abandoned task is nowhere', play([start, 'passed', start, { kind: 'abandoned', why: 'x' }]), ['do passed 1']],
];

test.each(cases)('%s, also in a history from before the lines had a kind', (_name, played, goes) => {
  expect(goesOf(played)).toEqual(goes);
  expect(goesOf({ ...played, history: played.history.map((line) => ({ ...line, kind: null })) })).toEqual(goes);
});

test('what a review found waits for you, and your choice sends it back to Do or lets it go on', () => {
  const found: Parameters<typeof play>[0] = [start, 'passed', start, 'passed', start, 'passed', approve(), start, { kind: 'remarked', run: 4, why: '', proof: [], list: ['x'] }];
  const loop = withMerge(READY_MADE.build!);
  const before = ['plan passed 1', 'do passed 3', 'check passed 5', 'you passed 6', 'review passed 8'];
  expect(goesOf(play(found, { loop }))).toEqual([...before, 'review now 9']);
  expect(goesOf(play([...found, again, start], { loop }))).toEqual([...before, 'review sent back 9 do', 'do now 11']);
  expect(goesOf(play([...found, { kind: 'went-on' }], { loop }))).toEqual([...before, 'lgtm:together now 10']);
});

test('a program that failed is no failed try, and the step goes on where it was', () => {
  const broke: TaskEvent = { kind: 'broke', run: 2, why: 'Orca is closed', proof: [], stop: true };
  const played = play([start, 'passed', start, broke, retry, start, 'failed', start]);
  expect(goesOf(played)).toEqual(['do passed 1', 'check failed 6 1 do', 'do now 8']);
  expect(pathOf(played.task, played.history, '').map(({ what }) => what)).toContain('Check could not go on, so the task stopped');
});

test('a wrong test name is no failed try either', () => {
  const played = play([start, 'passed', start, { kind: 'misnamed', run: 2, why: 'x', proof: [] }, start, 'passed', start, 'failed', start]);
  expect(goesOf(played)).toEqual(['do passed 1', 'do passed 5', 'check failed 7 1 do', 'do now 9']);
});

test('a new line is read by its kind, whatever its words are', () => {
  const [, { task, history }, goes] = cases[0]!;
  expect(goesOf({ task, history: history.map((line) => ({ ...line, what: 'other words' })) })).toEqual(goes);
});

test('nothing that was said gets lost, and a result stands where its step began', () => {
  const { task, history } = play([start, { kind: 'decided', text: 'Blue' }, 'passed', start, { kind: 'limit-hit', run: 2, until: 0 }, start, { kind: 'abandoned', why: 'not needed' }]);
  expect(pathOf(task, history, '').map(({ at, what }) => [at / MINUTE, what])).toEqual([
    [0, 'Task created: Filter'],
    [1, 'Do passed'],
    [2, 'You decided: Blue'],
    [4, 'Check started, done by lgtm'],
    [5, 'Check paused until 1970-01-01T00:00:00.000Z'],
    [6, 'Check started, done by lgtm'],
    [7, 'You abandoned the task'],
  ]);
  expect(pathOf(task, history, '')[1]).toMatchObject({ why: 'passed!', proof: ['log'] });
});

// These are the words of version 4 as people have them on disk. Don't change them when the words of new lines change.
test('a history written by version 4 keeps its path', () => {
  const { task } = play([start, 'passed', start, 'failed', start, 'passed', start, 'passed', again, start]);
  const lines: [string, string, HistoryRow['went']][] = [
    ['do', 'Task created: Filter', null],
    ['do', 'Do started, done by main', null],
    ['do', 'Do passed', 'well'],
    ['check', 'Check started, done by lgtm', null],
    ['check', 'Check failed, try 1 of 2', 'badly'],
    ['do', 'Do started, done by main', null],
    ['do', 'Do passed', 'well'],
    ['check', 'Check started, done by lgtm', null],
    ['check', 'Check passed', 'well'],
    ['you', 'You asked for changes, back to Do', 'badly'],
    ['do', 'Do started, done by main', null],
  ];
  const history = lines.map(([step, what, went], i) => ({ at: i * MINUTE, kind: null, step, what, went, why: '', proof: [] }));
  expect(goesOf({ task, history })).toEqual(['do passed 1', 'check failed 3 1 do', 'do passed 5', 'check passed 7', 'you sent back 8 do', 'do now 10']);
});

import { describe, expect, it } from 'vitest';
import type { Landing, Then } from './landing.ts';
import { looped, type Loop, quick, withJudge, withMerge, withoutJudge } from './loop.ts';
import type { HistoryRow, LineKind } from './path.ts';
import { READY_MADE } from './ready-made.ts';
import { doneBy, type Ended, kindOf, type Period, statisticsOf, type UsedRow, usualOf } from './statistics.ts';
import { apply, createTask, describe as say, type MateEvent, type Task, type TaskEvent } from './task.ts';
import { NO_TOKENS } from './weigh.ts';

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const build = withMerge(READY_MADE.build!);
const start: TaskEvent = { kind: 'started' };
const yes: TaskEvent = { kind: 'approved', parts: [] };
const again: TaskEvent = { kind: 'changes-requested', why: 'more room' };
const place = (name: string) => ({ kind: 'copy' as const, folder: `C:/${name}`, branch: `lgtm/${name}`, address: `${name}.localhost`, firstPort: 4600 });

type Events = [minute: number, TaskEvent | 'passed' | 'failed' | 'broke'][];
/** A task that ended, with what its `done` comes from. */
type Played = Ended & Task & { history: HistoryRow[] };
type More = { id?: number; loop?: Loop; from?: number; project?: string; parts?: string[]; turn?: number; used?: UsedRow[] | null };

/** Plays a task, each event at its minute. */
function play(events: Events, { id = 1, loop = build, from = 0, project = 'shop', parts = [], turn, used }: More = {}): Played {
  const at = (minute: number) => from + minute * MINUTE;
  let task = createTask(id, { project, title: `Task ${id}`, decisions: [], parts: parts.map((one) => ({ id: one, name: one, risk: 'low', changesDatabase: false })), loop, chat: { id: 'mine', pid: 7 }, place: turn === undefined ? { kind: 'normal', folder: 'C:/shop' } : { kind: 'none', folder: 'C:/shop' } }, at(0), turn);
  const history: HistoryRow[] = [{ at: at(0), kind: 'created', step: task.step, what: 'Task created', went: null, why: '', proof: [] }];
  for (const [minute, one] of events) {
    const event: TaskEvent = typeof one === 'string' ? { kind: one, run: task.runs, why: '', proof: [] } : one;
    const after = apply(task, event, at(minute));
    const line = say(task, event, after);
    if (line) history.push({ ...line, at: at(minute), kind: event.kind });
    task = after;
  }
  return { ...task, history, done: doneBy(task, history), used };
}
const did = (task: Played) => doneBy(task, task.history);
/** Each row in minutes. */
function worksOf(task: Played) {
  return Object.fromEntries(Object.entries(did(task).works).map(([kind, { ms, ...work }]) => [kind, { ...work, ...(ms !== undefined && { ms: ms / MINUTE }) }]));
}
const waitsOf = (task: Played) => Object.fromEntries(Object.entries(did(task).waits).flatMap(([what, ms]) => (ms ? [[what, ms / MINUTE]] : [])));
/** One try without a fix. Nobody judges a step that makes the work, so that one does not pass the first time either. */
const made = (ms: number) => ({ tries: 1, fixes: 0, cut: 0, again: 0, ms });
const good = (ms: number) => ({ ...made(ms), first: true });

/** Plan 5, Do 20, Check 2, your check 30, review 6, Test together 2, merge 1. */
const whole: Events = [[0, start], [5, 'passed'], [5, start], [25, 'passed'], [25, start], [27, 'passed'], [57, yes], [57, start], [63, 'passed'], [63, start], [65, { kind: 'passed', run: 5, why: '', proof: [], testedCommit: 't' }], [65, start], [66, 'passed']];
const quickly: Events = [[0, start], [10, 'passed'], [10, start], [12, 'passed'], [42, yes]];

const answer = (ended: Ended[], { project = null, days = null, now = DAY, ...more }: { project?: string | null; days?: Period; now?: number; open?: Parameters<typeof statisticsOf>[0]['open']; gone?: number } = {}) =>
  statisticsOf({ ended, open: [], gone: 0, ...more }, { project, days }, now);

describe('the kind of work of a step', () => {
  const kinds = (loop: Loop) => loop.steps.map(({ id }) => kindOf(loop, id)).join(' ');

  it('comes from who does it and where it stands, so the names and ids of a team do not matter', () => {
    const named = (loop: Loop): Loop => ({ ...loop, steps: loop.steps.map((step, i) => ({ ...step, id: step.does ? step.id : `step-${i}`, name: `My own step ${i}` })) });
    for (const loop of [build, named(build), withMerge(READY_MADE.design!), withMerge(READY_MADE.research!)]) expect(kinds(loop)).toBe('plan do check you review together merge');
    expect(kinds(quick(READY_MADE.build!))).toBe('do check you');
    expect(kinds(withJudge(looped(READY_MADE.build!, 5)))).toBe('plan do check judge review you');
  });

  it('is the work for every step that makes something, also one between the plan and the last one', () => {
    const [plan, work, ...rest] = READY_MADE.build!.steps;
    expect(kinds({ adviser: false, steps: [plan!, { ...work!, id: 'design', who: 'ux-ui-designer' }, work!, ...rest, { ...work!, id: 'notes' }] })).toBe('plan do do check you review other');
  });

  it('is no plan when your chat begins to write in the first step and an agent goes on', () => {
    const [, work, check, you] = READY_MADE.build!.steps;
    expect(kinds({ adviser: false, steps: [{ ...work!, id: 'write', name: 'Write the code' }, { ...work!, id: 'polish', who: 'ux-ui-designer' }, check!, you!] })).toBe('do do check you');
  });

  it('is known for a judge that the loop lost, and for nothing else that is gone', () => {
    const loop = withoutJudge(withJudge(looped(READY_MADE.build!, 5)), 'you');
    expect([kindOf(loop, 'lgtm:judge'), kindOf(loop, 'constructor')]).toEqual(['judge', 'other']);
  });
});

describe('the time', () => {
  it('goes to the steps and to the waits, and none of it to both', () => {
    const task = play(whole);
    expect(worksOf(task)).toEqual({ plan: made(5), do: made(20), check: good(2), you: good(30), review: good(6), together: good(2), merge: good(1) });
    expect(waitsOf(task)).toEqual({ check: 30 });
    expect(did(task)).toMatchObject({ all: 66 * MINUTE, lost: 0 });
  });

  it('of a step is that of all its tries together', () => {
    const task = play([[0, start], [5, 'passed'], [5, start], [25, 'passed'], [25, start], [27, 'failed'], [27, start], [37, 'passed'], [37, start], [40, 'passed'], [41, yes]], { loop: { ...build, steps: build.steps.slice(0, 4) } });
    expect(worksOf(task)).toMatchObject({ do: { ms: 30, tries: 2, fixes: 0, again: 1 }, check: { ms: 5, tries: 2, fixes: 1, first: false } });
  });

  it('with a question or a stop is yours, and not that of the step', () => {
    const task = play([[0, start], [5, { kind: 'asked', question: 'Which date?' }], [45, { kind: 'decided', text: 'Today' }], [50, 'passed'], [50, start], [51, 'broke'], [52, start], [53, 'broke'], [73, { kind: 'retried', why: '' }], [73, start], [75, 'passed'], [80, yes]], { loop: quick(READY_MADE.build!) });
    expect(worksOf(task)).toMatchObject({ do: { ms: 10 }, check: { ms: 2, tries: 1, cut: 2, first: true } });
    expect(waitsOf(task)).toEqual({ answer: 60, check: 5, other: 1 });
  });

  it('in the queue stands apart from other waits', () => {
    const task = play([[30, { kind: 'let-in', place: { kind: 'normal', folder: 'C:/shop' } }], [37, start], [47, 'passed'], [47, start], [49, 'passed'], [50, yes]], { loop: quick(READY_MADE.build!), turn: 1 });
    expect(waitsOf(task)).toEqual({ queue: 30, other: 7, check: 1 });
  });

  it('of a pause for the usage limit is a wait, and the work before it counts', () => {
    const task = play([[0, start], [8, { kind: 'limit-hit', run: 1, until: 60 * MINUTE }], [60, start], [70, 'passed'], [70, start], [71, 'passed'], [72, yes]], { loop: quick(READY_MADE.build!) });
    expect(worksOf(task).do).toEqual({ ...made(18), cut: 1 });
    expect(waitsOf(task)).toMatchObject({ other: 52 });
  });

  it('of a try without an end is left out, and the next try counts', () => {
    const lines = (...all: [minute: number, kind: LineKind][]): HistoryRow[] => all.map(([minute, kind]) => ({ at: minute * MINUTE, kind, step: 'plan', what: '', went: null, why: '', proof: [] }));
    const task = play([]);
    const night = { ...task, state: { kind: 'abandoned' as const, why: '' }, history: lines([0, 'created'], [0, 'started'], [700, 'started'], [710, 'passed']) };
    expect(worksOf(night).plan).toEqual({ ms: 10, tries: 1, fixes: 0, cut: 1, again: 0 });
    expect(did(night).lost).toBe(700 * MINUTE);
    // Nobody knows a time here, so there is none, and no 0.
    expect(worksOf({ ...night, history: lines([0, 'created'], [0, 'started']) }).plan).toEqual({ tries: 0, fixes: 0, cut: 1, again: 0 });
    expect(worksOf({ ...night, history: lines([0, 'created'], [0, 'started'], [700, 'broke'], [700, 'started'], [705, 'passed']) }).plan).toMatchObject({ ms: 5, tries: 1, cut: 1 });
  });

  it('with a question of your chat is yours only while your chat works', () => {
    const question: TaskEvent = { kind: 'asked', question: 'Which date?' };
    const answered: TaskEvent = { kind: 'decided', text: 'Today' };
    const planned = play([[0, start], [5, question], [25, answered], [30, 'passed'], [30, { kind: 'abandoned', why: '' }]]);
    expect([worksOf(planned).plan, waitsOf(planned)]).toEqual([made(30), {}]);
    const queued = play([[5, question], [500, { kind: 'let-in', place: { kind: 'normal', folder: 'C:/shop' } }], [500, start], [510, answered], [520, 'passed'], [520, start], [521, 'passed'], [522, yes]], { loop: quick(READY_MADE.build!), turn: 1 });
    expect([worksOf(queued).do, waitsOf(queued)]).toEqual([made(10), { queue: 500, answer: 10, check: 1 }]);
  });
});

describe('the time of a swarm', () => {
  const mate = (event: MateEvent): TaskEvent => ({ kind: 'mate', mate: 2, event });
  const done = { why: '', proof: [], notDone: [], shows: [], outside: [] };
  const own = (run: number): TaskEvent => ({ kind: 'own-done', run, done });
  const mateDone: TaskEvent = { kind: 'mate-done', mate: 2, run: 3, tip: 't', done };
  const joined: TaskEvent = { kind: 'mate-joined', mate: 2 };
  const all = (run: number): TaskEvent => ({ kind: 'passed', run, why: '', proof: [] });
  const over: TaskEvent = { kind: 'abandoned', why: '' };
  /** Two agents begin with Do at minute 5. */
  const swarmOn = (loop: Loop, ...events: Events) => play([
    [0, { kind: 'swarm-set', most: 3 }], [0, start], [5, 'passed'],
    [5, { kind: 'split', from: 'c', first: { parts: ['p1'], files: ['a/'] }, mates: [{ parts: ['p2'], files: ['b/'], place: place('b') }] }],
    [5, start], [5, { kind: 'launched', run: 2, agent: { id: 'a1', chat: 'c1' } }], [5, mate({ kind: 'place-ready' })], [5, mate({ kind: 'started' })], [5, mate({ kind: 'launched', run: 3, agent: { id: 'a2', chat: 'c2' } })],
    ...events,
  ], { loop, parts: ['p1', 'p2'] });
  const swarm = (...events: Events) => swarmOn(build, ...events);

  it('counts once, as one try', () => {
    expect(worksOf(swarm([15, own(2)], [25, mateDone], [26, joined], [26, all(2)], [26, over])).do).toEqual(made(21));
  });

  it('of a piece that is finished counts, also when the same agent breaks later', () => {
    const clashed: TaskEvent = { kind: 'mate-clashed', mate: 2, files: ['a'], why: 'The same line' };
    const solved = swarm([30, own(2)], [40, mateDone], [41, clashed], [41, start], [45, own(4)], [45, joined], [45, all(4)], [45, over]);
    expect(worksOf(solved).do).toEqual(made(40));
    const task = swarm([30, own(2)], [40, mateDone], [41, clashed], [41, start], [43, 'broke'], [44, start], [50, own(5)], [51, joined], [51, all(5)], [51, over]);
    expect(worksOf(task).do).toEqual({ ...made(43), cut: 1 });
    // Nobody knows how long the one that broke worked.
    expect([waitsOf(task), did(task).lost]).toEqual([{ other: 1 }, 2 * MINUTE]);
  });

  it('is yours after lgtm could not join the work, until you ask for another try', () => {
    const task = swarm([30, own(2)], [40, mateDone], [41, { kind: 'join-stuck', why: 'The folder is gone' }], [341, { kind: 'retried', why: '' }], [343, joined], [343, all(2)], [343, over]);
    expect(worksOf(task).do).toEqual(made(38));
    expect([waitsOf(task), did(task).lost]).toEqual([{ answer: 300 }, 0]);
  });

  it('goes on after that while another agent still works', () => {
    const third = (event: MateEvent): TaskEvent => ({ kind: 'mate', mate: 3, event });
    const task = play([
      [0, { kind: 'swarm-set', most: 3 }], [0, start], [5, 'passed'],
      [5, { kind: 'split', from: 'c', first: { parts: ['p1'], files: ['a/'] }, mates: [{ parts: ['p2'], files: ['b/'], place: place('b') }, { parts: ['p3'], files: ['c/'], place: place('c') }] }],
      [5, start], [5, { kind: 'launched', run: 2, agent: { id: 'a1', chat: 'c1' } }],
      [5, mate({ kind: 'place-ready' })], [5, mate({ kind: 'started' })], [5, mate({ kind: 'launched', run: 3, agent: { id: 'a2', chat: 'c2' } })],
      [5, third({ kind: 'place-ready' })], [5, third({ kind: 'started' })], [5, third({ kind: 'launched', run: 4, agent: { id: 'a3', chat: 'c3' } })],
      [10, own(2)], [15, mateDone], [20, { kind: 'join-stuck', why: 'The folder is gone' }], [22, { kind: 'retried', why: '' }], [23, joined],
      [120, { kind: 'mate-done', mate: 3, run: 4, tip: 't', done }], [121, { kind: 'mate-joined', mate: 3 }], [121, all(2)], [121, over],
    ], { parts: ['p1', 'p2', 'p3'] });
    expect([worksOf(task).do, waitsOf(task)]).toEqual([made(114), { answer: 2 }]);
  });

  it('ends at your retry when that goes back to the plan', () => {
    const backToPlan: Loop = { ...build, steps: build.steps.map((step) => (step.id === 'do' ? { ...step, if_fails: 'plan' } : step)) };
    const task = swarmOn(backToPlan, [10, own(2)], [15, mateDone], [20, { kind: 'join-stuck', why: 'The folder is gone' }], [22, { kind: 'retried', why: 'another way', change: true }], [22, start], [72, 'passed'], [72, start], [92, 'passed'], [92, over]);
    expect([worksOf(task).plan!.ms, worksOf(task).do!.ms]).toEqual([55, 35]);
  });

  it('with a question of the first agent ends at its own answer, and not at one for another agent', () => {
    const asks = (run: number): MateEvent & TaskEvent => ({ kind: 'agent-asked', run, questions: [{ question: 'Which date?' }] });
    const task = swarm([10, asks(2)], [30, { kind: 'answered', question: 1, text: 'Today' }], [35, mate(asks(3))], [50, { kind: 'answered', question: 2, text: 'Today' }], [60, own(2)], [60, mateDone], [60, joined], [60, all(2)], [60, over]);
    expect([worksOf(task).do, waitsOf(task)]).toEqual([made(35), { answer: 20 }]);
  });
});

describe('the tries', () => {
  it('of a step that makes the work have no result when its worker gave up', () => {
    const task = play([[0, start], [5, 'failed'], [5, start], [9, 'passed'], [9, { kind: 'abandoned', why: '' }]]);
    expect(worksOf(task).plan).toEqual({ ...made(9), cut: 1 });
    expect(answer([task]).tries).toEqual([{ kind: 'plan', tries: 1, cut: 1, judged: null }]);
    // An old history can have lost the start.
    expect(worksOf({ ...task, history: task.history.filter(({ at, kind }) => at > 0 || kind !== 'started') }).plan).toEqual({ ...made(4), cut: 1 });
  });

  it('say what had to be fixed first, and not what came after your changes', () => {
    const task = play([...whole.slice(0, 6), [57, again], [57, start], [67, 'passed'], [67, start], [68, 'passed'], [70, yes], [70, start], [75, 'failed']]);
    expect(worksOf(task)).toMatchObject({ do: { tries: 2, fixes: 0, again: 1 }, you: { tries: 2, fixes: 1, again: 1, first: false }, review: { tries: 1, fixes: 1, first: false } });
  });

  it('count a review with remarks as one to fix only when you let them be fixed', () => {
    const remarked: TaskEvent = { kind: 'remarked', run: 4, why: '', proof: [], list: ['a name'] };
    const until: Events = [...whole.slice(0, 8), [60, remarked]];
    expect(worksOf(play([...until, [61, { kind: 'went-on' }]])).review).toMatchObject({ tries: 1, fixes: 0, first: true });
    expect(worksOf(play([...until, [61, { kind: 'changes-requested', why: 'yes' }]])).review).toMatchObject({ tries: 1, fixes: 1, first: false });
  });

  it('ask for a fix when a named test did not run, and not when work comes back from origin for a change', () => {
    const misnamed = play([[0, start], [5, 'passed'], [5, start], [25, 'passed'], [25, start], [27, { kind: 'misnamed', run: 3, why: 'No such test', proof: [] }], [27, { kind: 'abandoned', why: '' }]]);
    expect(worksOf(misnamed).check).toEqual({ ...good(2), fixes: 1, first: false });
    const landing: Landing = { kind: 'pull-request', then: 'checks', how: 'merge' };
    const back = play([...whole.slice(0, -1), [66, { kind: 'sent-away', run: 6, did: 'open', says: 'waits', asks: false }], [96, { kind: 'retried', why: 'more room', change: true }], [96, start], [99, { kind: 'abandoned', why: '' }]], { loop: withMerge(READY_MADE.build!, landing) });
    expect(worksOf(back).merge).toEqual({ tries: 0, fixes: 0, cut: 1, again: 0, ms: 1 });
  });

  it('pass the first time only when every step of that kind did', () => {
    const [plan, work, check, you, review] = READY_MADE.build!.steps;
    const loop: Loop = { adviser: false, steps: [plan!, work!, check!, you!, review!, { ...review!, id: 'security' }] };
    const reviewed = (...last: Events) => worksOf(play([...whole.slice(0, 7), [57, start], [60, 'passed'], [60, start], ...last], { loop })).review;
    expect(reviewed([63, 'passed'])).toEqual({ tries: 2, fixes: 0, cut: 0, again: 0, ms: 6, first: true });
    expect(reviewed([63, 'failed'], [63, { kind: 'abandoned', why: '' }])).toEqual({ tries: 2, fixes: 1, cut: 0, again: 0, ms: 6, first: false });
  });

  it('count your check once, also when you approve its parts one by one', () => {
    const task = play([...whole.slice(0, 6), [30, { kind: 'approved', parts: ['p1'] }], [57, { kind: 'approved', parts: ['p2'] }]], { parts: ['p1', 'p2'] });
    expect(worksOf(task).you).toEqual(good(30));
  });

  it('are the same in old lines without a kind', () => {
    const task = play([[0, start], [5, 'passed'], [5, start], [25, 'passed'], [25, start], [27, 'failed'], [27, start], [30, 'passed'], [30, start], [31, 'passed'], [40, again], [40, start], [41, 'passed'], [41, start], [42, 'passed'], [43, yes]], { loop: { ...build, steps: build.steps.slice(0, 4) } });
    expect(did({ ...task, history: task.history.map((line) => ({ ...line, kind: null })) })).toEqual(did(task));
  });

  it('of every round of a loop count', () => {
    const loop = withMerge(looped(READY_MADE.build!, 3));
    const task = play([[0, start], [5, 'passed'], [5, start], [15, 'passed'], [15, start], [16, 'failed'], [16, start], [26, 'passed'], [26, start], [27, 'passed'], [27, start], [30, 'passed'], [40, yes]], { loop });
    expect(worksOf(task)).toMatchObject({ do: { tries: 2, ms: 20 }, check: { tries: 2, fixes: 1, first: false }, review: { tries: 1, fixes: 0, first: true } });
  });
});

describe('the page', () => {
  it('has the middle one and the longest from five on, and each one below that', () => {
    expect(usualOf([9, 1, 5, 3])).toEqual({ of: 4, each: [1, 3, 5, 9] });
    expect(usualOf([9, 1, 5, 3, 100])).toEqual({ of: 5, usual: 5, most: 100 });
    expect(usualOf([9, 1, 5, 3, 100, 7])).toEqual({ of: 6, usual: 6, most: 100 });
    expect(usualOf([])).toEqual({ of: 0, each: [] });
  });

  it('takes the time only from tasks that are done, and the tries from all that ended', () => {
    const givenUp = play([[0, start], [2, 'failed'], [3, start], [4, { kind: 'abandoned', why: '' }]], { id: 2 });
    const { ended, time, tries, tasks } = answer([play(whole), givenUp, play(quickly, { id: 3, loop: quick(READY_MADE.build!) })]);
    expect(ended).toEqual({ all: 3, done: 2, landed: { merged: 1, open: 0, nothing: 0, hand: 1 }, notPicked: 0 });
    expect(time.all).toEqual({ of: 2, each: [42 * MINUTE, 66 * MINUTE] });
    expect(time.works.find(({ kind }) => kind === 'plan')?.ms).toEqual({ of: 1, each: [5 * MINUTE] });
    expect(time.works.some(({ kind }) => kind === 'you')).toBe(false);
    expect(tries.find(({ kind }) => kind === 'plan')).toEqual({ kind: 'plan', tries: 1, cut: 2, judged: null });
    expect(tries.find(({ kind }) => kind === 'check')).toEqual({ kind: 'check', tries: 2, cut: 0, judged: { tasks: 2, fixes: 0, first: 2 } });
    expect(tasks.map(({ id, reviews, fixes }) => [id, reviews, fixes])).toEqual([[1, 1, 0], [3, 0, 0], [2, 0, 0]]);
  });

  it('says how many steps of a task were done again, and none for a task in which all went well', () => {
    const again: Events = [...whole.slice(0, 6), [57, { kind: 'changes-requested', why: 'more room' }], [57, start], [67, 'passed'], [67, start], [68, 'broke'], [69, start], [70, 'passed'], [71, yes], [71, start], [75, 'passed'], [75, { kind: 'abandoned', why: '' }]];
    // Do, Check and your check. What broke before it had a result was not done.
    expect(answer([play(whole), play(again, { id: 2 })]).tasks.map(({ id, again }) => [id, again])).toEqual([[2, 3], [1, 0]]);
  });

  it('says how many tasks have a try of which nobody knows when it stopped', () => {
    const broke = (minute: number): Events => [[0, start], [minute, 'broke'], [minute + 1, start], [minute + 5, 'passed'], [minute + 5, start], [minute + 6, 'passed'], [minute + 7, yes]];
    const loop = quick(READY_MADE.build!);
    expect(answer([play(quickly, { loop }), play(broke(20), { id: 2, loop }), play(broke(0.5), { id: 3, loop })]).time.lost).toBe(1);
  });

  it('says as yours the time of your checks, of your answers and of your stops', () => {
    const task = play([[0, start], [5, { kind: 'asked', question: 'Which date?' }], [45, { kind: 'decided', text: 'Today' }], [50, 'passed'], [50, start], [51, 'broke'], [52, start], [53, 'broke'], [73, { kind: 'retried', why: '' }], [73, start], [75, 'passed'], [80, yes]], { loop: quick(READY_MADE.build!) });
    const { time, tasks } = answer([task]);
    expect([time.yours, tasks[0]!.yours]).toEqual([{ of: 1, each: [65 * MINUTE] }, 65 * MINUTE]);
  });

  it('says 1 of a wait only for a task that had it', () => {
    const waits = answer([play(whole), play([[0.5, start], [10, 'passed'], [20, start], [22, 'passed'], [42, yes]], { id: 2, loop: quick(READY_MADE.build!) })]).time.waits;
    expect(waits).toEqual([{ what: 'check', ms: { of: 2, each: [20 * MINUTE, 30 * MINUTE] } }, { what: 'other', ms: { of: 1, each: [10.5 * MINUTE] } }]);
  });

  it('keeps to the project and to the day on which a task ended', () => {
    const now = 100 * DAY;
    const ended = [play(quickly, { id: 1, loop: quick(READY_MADE.build!), from: 9 * DAY }), play(quickly, { id: 2, loop: quick(READY_MADE.build!), from: 70 * DAY - 42 * MINUTE }), play(quickly, { id: 3, loop: quick(READY_MADE.build!), from: 99 * DAY, project: 'menu' })];
    const ids = (chosen: { project?: string; days?: Period }) => answer(ended, { now, ...chosen }).tasks.map(({ id }) => id);
    expect([ids({}), ids({ days: 90 }), ids({ days: 30 }), ids({ days: 30, project: 'shop' }), ids({ project: 'gone' })]).toEqual([[3, 2, 1], [3, 2], [3, 2], [2], []]);
    expect(answer(ended, { now, days: 30, project: 'shop', open: [{ project: 'shop' }, { project: 'menu' }], gone: 4 })).toMatchObject({ projects: ['menu', 'shop'], open: 1, gone: 4 });
  });

  it('tells an attempt that you did not pick from a task that you gave up', () => {
    const contest = { id: 1, of: 2, way: '' };
    const left: Events = [[0, start], [1, { kind: 'abandoned', why: '' }]];
    const lost: Played = { ...play(left, { id: 2 }), contest: { ...contest, letter: 'B' } };
    const won = { ...contest, letter: 'A' as const, alone: true as const, picked: true as const };
    expect(answer([{ ...play(whole), contest: won }, lost, play(left, { id: 3 })]).ended).toMatchObject({ all: 3, done: 1, notPicked: 1 });
    // The one you picked can still be on its way, or you picked none.
    expect(answer([lost], { open: [{ project: 'shop', contest: won }] }).ended.notPicked).toBe(1);
    // You gave up this one, so the other one went on alone and you never picked.
    expect(answer([lost], { open: [{ project: 'shop', contest: { ...contest, letter: 'A', alone: true } }] }).ended.notPicked).toBe(0);
    expect(answer([lost, { ...lost, id: 1, contest: { ...contest, letter: 'A' } }]).ended.notPicked).toBe(0);
  });

  it('says merged only of work that lgtm merged or saw merged', () => {
    const landed = (landing: Landing | null, events = whole) => Object.entries(answer([play(events, { loop: withMerge(READY_MADE.build!, landing) })]).ended.landed).flatMap(([how, n]) => (n ? [how] : [])).join();
    const pull = (then: Then): Landing => ({ kind: 'pull-request', then, how: 'merge' });
    for (const landing of [{ kind: 'here' }, { kind: 'push' }, { kind: 'branch' }, pull('you'), pull('checks')] satisfies Landing[]) expect(landed(landing)).toBe('merged');
    expect(landed(pull('open'))).toBe('open');
    const nothing: Events = whole.map((one) => (one[0] === 65 && one[1] !== start ? [65, 'passed'] : one));
    expect([landed({ kind: 'here' }, nothing), landed(pull('open'), nothing)]).toEqual(['nothing', 'nothing']);
    expect(landed(null, whole.slice(0, 9))).toBe('hand');
  });

  it('counts the tokens of tasks with a whole count, by kind of work and by model', () => {
    const row = (step: string, model: string, input: number, who: UsedRow['who'] = 'agent'): UsedRow => ({ ...NO_TOKENS, step, model, input, who });
    const { tokens, tasks } = answer([
      play(whole, { id: 1, used: [row('plan', 'opus', 10), row('plan', 'haiku', 1), row('do', 'opus', 30, 'you'), row('do', 'opus', 5, 'adviser'), row('help:researcher', 'opus', 2, 'adviser')] }),
      play(whole, { id: 2, used: null }),
      play(whole, { id: 3 }),
      play(whole, { id: 4, used: [row('do', 'opus', 7)] }),
    ]);
    // The third one used none, so it has nothing to count.
    expect(tokens).toEqual({
      tasks: 3,
      all: { of: 2, each: [7, 48] },
      kinds: [{ kind: 'plan', used: { of: 1, each: [11] } }, { kind: 'do', used: { of: 2, each: [7, 30] } }, { kind: 'help', used: { of: 1, each: [7] } }],
      models: [{ model: 'haiku', used: { of: 1, each: [1] } }, { model: 'opus', used: { of: 2, each: [7, 47] } }],
    });
    expect(tasks.map(({ id, used }) => [id, used])).toEqual([[4, 7], [3, 0], [2, null], [1, 48]]);
  });

  it('says nothing when no task ended', () => {
    expect(answer([])).toMatchObject({ projects: [], ended: { all: 0 }, time: { works: [], waits: [] }, tries: [], tokens: { kinds: [], models: [] }, tasks: [] });
  });
});

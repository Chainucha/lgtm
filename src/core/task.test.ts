import { expect, test } from 'vitest';
import { alertOf, mayOfferToStopAsking } from './alert.ts';
import { ADVICE_LATE_MS, HELP, type Rung } from './help.ts';
import { looped, loopedProblem, loopProblems, quick, savingProblems, withJudge, withMerge } from './loop.ts';
import { READY_MADE } from './ready-made.ts';
import { nextInQueue, projectIsFull, queueOf, queueWords, waitsFor } from './schedule.ts';
import { apply, createTask, NotAllowed, RETRY_AFTER_MS, type NewTask, type Part, roundOf, roundsNow, type Task, type TaskEvent } from './task.ts';
import { label, walk } from './walk.ts';

const build = READY_MADE.build!;
const input: NewTask = { project: 'shop', title: 'Filter the list', decisions: [], parts: [], loop: build, chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: 'C:/shop' } };
const limits = { agentsAtOnce: 2, openTasksPerProject: () => 3 };
const MINUTE = 60_000;

const play = (task: Task, ...events: TaskEvent[]) => events.reduce((t, event) => apply(t, event, 0), task);
const start: TaskEvent = { kind: 'started' };
const pass = (run: number): TaskEvent => ({ kind: 'passed', run, why: 'it works', proof: ['test output'] });
const fail = (run: number): TaskEvent => ({ kind: 'failed', run, why: 'a test broke', proof: [] });
const make = (id: number, more: Partial<NewTask> = {}, at = 0) => createTask(id, { ...input, ...more }, at);
const part = (id: string, more: Partial<Part> = {}): Part => ({ id, name: id, risk: 'low', changesDatabase: false, ...more });

const atCheck = () => play(make(1), start, pass(1), start, pass(2), start);
const atYou = (more: Partial<NewTask> = {}) => play(make(1, more), start, pass(1), start, pass(2), start, pass(3));

test('the first failed check stays grey and goes back to Do, the second stops the task in red', () => {
  const once = play(atCheck(), fail(3));
  expect(once).toMatchObject({ step: 'do', state: { kind: 'ready' } });
  expect(alertOf(once, MINUTE, 0, [once])).toBe('grey');

  const twice = play(once, start, pass(4), start, fail(5));
  expect(twice.state).toEqual({ kind: 'needs-you', why: 'a test broke' });
  expect(alertOf(twice, MINUTE, 0, [twice])).toBe('red');
});

test('a step with no earlier step to go back to is tried again itself', () => {
  const once = play(make(1), start, fail(1));
  expect(once).toMatchObject({ step: 'plan', state: { kind: 'ready' } });
  expect(play(once, start, fail(2)).state.kind).toBe('needs-you');
});

test('a usage limit pauses the task, continues at the same step and is not a failed try', () => {
  const until = 5 * MINUTE;
  const paused = play(atCheck(), { kind: 'limit-hit', run: 3, until });
  expect(alertOf(paused, MINUTE, 0, [paused])).toBe('grey');
  expect(waitsFor(paused, [paused], limits, until - 1)).toContain('usage limit');
  expect(() => apply(paused, start, until - 1)).toThrow(NotAllowed);
  expect(waitsFor(paused, [paused], limits, until)).toBeNull();

  const again = apply(paused, start, until);
  expect(again).toMatchObject({ step: 'check', state: { kind: 'running' }, fails: {} });
  expect(play(again, fail(4)).state.kind).toBe('ready');
});

test('a step with the id "constructor" stops after its tries like any other', () => {
  const odd = { ...build, steps: [{ ...build.steps[0]!, id: 'constructor', tries: 2 }, ...build.steps.slice(1)] };
  const once = play(make(1, { loop: odd }), start, fail(1));
  expect(once).toMatchObject({ state: { kind: 'ready' }, fails: { constructor: 1 } });
  expect(play(once, start, fail(2))).toMatchObject({ state: { kind: 'needs-you' }, fails: { constructor: 2 } });
});

test('a program that fails keeps the task at its step: first a pause, then a stop, and another try repeats only that step', () => {
  const broke = (run: number): TaskEvent => ({ kind: 'broke', run, why: 'Orca is closed', proof: [] });
  const paused = play(atCheck(), broke(3));
  expect(paused).toMatchObject({ step: 'check', state: { kind: 'paused', until: RETRY_AFTER_MS, why: 'Orca is closed' }, fails: {} });
  expect(waitsFor(paused, [paused], limits, RETRY_AFTER_MS - 1)).toBe('a second try in half a minute. Orca is closed');
  const stopped = apply(apply(paused, start, RETRY_AFTER_MS), broke(4), RETRY_AFTER_MS);
  expect(stopped).toMatchObject({ step: 'check', state: { kind: 'needs-you', why: 'Orca is closed' } });
  expect(stopped.advice).toBeUndefined();
  expect(play(stopped, { kind: 'retried', why: '' })).toMatchObject({ step: 'check', state: { kind: 'ready' } });
  // Such as a package that can't be installed: repeating the step would stop there each time.
  expect(play(stopped, { kind: 'retried', why: 'Take the old version', change: true })).toMatchObject({ step: 'do', state: { kind: 'ready' } });
});

test('another try of work that failed goes back to Do, also for a task that was saved before lgtm told the two apart', () => {
  const stopped: Task = { ...atCheck(), state: { kind: 'needs-you', why: 'Failed: Tests' } };
  expect(play(stopped, { kind: 'retried', why: '' })).toMatchObject({ step: 'do', state: { kind: 'ready' } });
});

test('a late or repeated answer from an older run changes nothing', () => {
  const failed = play(atCheck(), fail(3));
  expect(apply(failed, fail(3), 0)).toBe(failed);
  const running = play(failed, start);
  expect(apply(running, pass(3), 0)).toBe(running);
  expect(() => apply(running, pass(99), 0)).toThrow(NotAllowed);
});

test('low and medium parts are approved together, each high part on its own', () => {
  const parts = [part('text'), part('list', { risk: 'medium' }), part('login', { risk: 'high' }), part('prices', { changesDatabase: true })];
  const task = atYou({ parts });
  expect(alertOf(task, MINUTE, 0, [task])).toBe('amber');
  expect(() => play(task, { kind: 'approved', parts: ['text', 'prices'] })).toThrow('high-risk');
  expect(() => play(task, { kind: 'approved', parts: [] })).toThrow(NotAllowed);

  const some = play(task, { kind: 'approved', parts: ['text', 'list'] }, { kind: 'approved', parts: ['login'] });
  expect(some.step).toBe('you');
  expect(play(some, { kind: 'approved', parts: ['prices'] }).step).toBe('review');
});

test('a yes for everything at once counts when you ticked each high part, and never for a part of it', () => {
  const task = atYou({ parts: [part('text'), part('login', { risk: 'high' }), part('prices', { risk: 'high' })] });
  const parts = ['text', 'login', 'prices'];
  expect(play(task, { kind: 'approved', parts, looked: ['login', 'prices'] }).step).toBe('review');
  expect(() => play(task, { kind: 'approved', parts, looked: ['login'] })).toThrow('high-risk');
  expect(() => play(task, { kind: 'approved', parts: ['login'], looked: [] })).toThrow('high-risk');
  // For example a risky change that lgtm found after the page was loaded.
  expect(() => play(task, { kind: 'approved', parts, looked: ['login', 'prices'], found: [part('found', { risk: 'high' })] })).toThrow('nothing was approved');
});

test('a part that changes the database is always high risk, also when set later', () => {
  const later = play(make(1), { kind: 'parts-set', parts: [part('prices', { changesDatabase: true })] });
  expect(later.parts[0]!.risk).toBe('high');
});

test('asking for changes goes back to Do and needs a new approval of every part', () => {
  const parts = [part('text'), part('login', { risk: 'high' })];
  const back = play(atYou({ parts }), { kind: 'approved', parts: ['text'] }, { kind: 'changes-requested', why: 'wrong colour' });
  expect(back).toMatchObject({ step: 'do', state: { kind: 'ready' } });
  const again = play(back, start, pass(4), start, pass(5));
  expect(again.state).toEqual({ kind: 'your-turn', approved: [] });
});

test('a running task keeps its old loop when the team is edited', () => {
  const team = structuredClone(build);
  const task = make(1, { loop: team });
  team.steps.splice(0, 4);
  expect(task.loop.steps.map((step) => step.id)).toEqual(['plan', 'do', 'check', 'you', 'review']);
});

test('at most two agents work at once across all projects, and the main terminal is not counted', () => {
  const [one, two] = [play(make(1), start), play(make(2, { project: 'blog' }), start)];
  const third = make(3, { project: 'app' });
  expect(waitsFor(third, [one, third], limits, 0)).toBeNull();
  expect(waitsFor(third, [one, two, third], limits, 0)).toContain('2 agents');
  const inMain = play(two, pass(1), start);
  expect(waitsFor(third, [one, inMain, third], limits, 0)).toBeNull();
});

test('tasks that change the database wait for each other inside one project', () => {
  const parts = [part('prices', { changesDatabase: true })];
  const second = make(2, { parts }, 1);
  const first = play(make(3, {}, 0), { kind: 'parts-set', parts });
  expect(waitsFor(second, [second, first], limits, 1)).toContain('task 3');
  expect(waitsFor(first, [second, first], limits, 1)).toBeNull();
  expect(waitsFor(second, [second, { ...first, project: 'blog' }], limits, 1)).toBeNull();
  expect(waitsFor(second, [second, play(first, { kind: 'abandoned', why: '' })], limits, 1)).toBeNull();
});

test('a project takes three open tasks', () => {
  const three = [make(1), make(2), make(3)];
  expect(projectIsFull('shop', three, limits)).toContain('1, 2, 3');
  expect(projectIsFull('blog', three, limits)).toBeNull();
  expect(projectIsFull('shop', [make(1), make(2), play(make(3), { kind: 'abandoned', why: '' })], limits)).toBeNull();
});

const queued = (id: number, turn: number, more: Partial<NewTask> = {}, at = 0) => createTask(id, { ...input, place: { kind: 'none', folder: 'C:/shop' }, ...more }, at, turn);
const behind = (task: Task, ...after: number[]) => play(task, { kind: 'linked', after: after.map((id) => ({ task: id, why: 'uses it' })) });
const letIn: TaskEvent = { kind: 'let-in', place: { kind: 'normal', folder: 'C:/shop' } };

test('the first task of the queue that waits for no other goes in as soon as there is room', () => {
  const open = [make(1), make(2), make(3)];
  const queue = [behind(queued(4, 1), 1), queued(5, 3), queued(6, 2), queued(7, 1, { project: 'blog' })];
  const all = [...open, ...queue];
  expect(projectIsFull('shop', all, limits)).toContain('3 open tasks: 1, 2, 3');
  expect(queueOf('shop', all).map(({ id }) => id)).toEqual([4, 6, 5]);
  expect(nextInQueue('shop', all, limits)).toBeUndefined();
  expect(nextInQueue('shop', all.slice(1), limits)?.id).toBe(6);
  expect(nextInQueue('shop', [play(make(1), start, pass(1), start, pass(2), start, pass(3), { kind: 'approved', parts: [] }, start, pass(4)), ...all.slice(1)], limits)?.id).toBe(4);
});

test('an open task that waits for the queue takes up no room, also behind other waiting tasks', () => {
  const all = [behind(make(1), 5), behind(make(2), 1), make(3), make(4, { project: 'blog' }), queued(5, 1)];
  expect(projectIsFull('shop', all, { ...limits, openTasksPerProject: () => 1 })).toContain('1 open tasks: 3');
  expect(nextInQueue('shop', all, { ...limits, openTasksPerProject: () => 2 })?.id).toBe(5);
  const atWork = play(make(1), start);
  expect(projectIsFull('shop', [behind(atWork, 5), queued(5, 1)], { ...limits, openTasksPerProject: () => 1 })).toContain('tasks: 1');
});

test('a task in the queue says where it stands and what it waits for', () => {
  const gone = play(make(1), { kind: 'abandoned', why: '' });
  const all = [gone, make(2), queued(3, 1), behind(queued(4, 2), 2), behind(queued(5, 3), 1)];
  expect(all.slice(2).map((task) => queueWords(task, all))).toEqual([
    'In the queue, place 1. It starts by itself when there is room',
    'In the queue, place 2. It waits for task 2',
    expect.stringContaining('In the queue, place 3. It waits for task 1, which was abandoned. Run lgtm unlink 5 --after 1'),
  ]);
  expect(all.slice(2).map((task) => alertOf(task, MINUTE, 0, all))).toEqual(['grey', 'grey', 'amber']);
  expect(waitsFor(all[2]!, all, limits, 0)).toBe('room in shop');
});

test('a task in the queue takes decisions, questions and links, and refuses everything about a step', () => {
  const task = queued(4, 1);
  const parts = [part('text')];
  const refused: TaskEvent[] = [start, pass(0), { kind: 'approved', parts: [] }, { kind: 'retried', why: '' }, { kind: 'parts-set', parts }, { kind: 'part-worked', part: 1, done: false }, { kind: 'place-ready' }, { kind: 'advice-asked' }];
  for (const event of refused) expect(() => apply(task, event, 0), event.kind).toThrow('Task 4 is in the queue, so none of its steps has started');
  const next = behind(play(task, { kind: 'asked', question: 'Which one?' }, { kind: 'decided', text: 'the first' }), 1);
  expect(next).toMatchObject({ state: { kind: 'queued' }, decisions: [{ text: 'the first' }], after: [1] });
  expect(play(next, letIn, start)).toMatchObject({ decisions: [{ text: 'the first' }], after: [1], place: { kind: 'normal' }, placeReady: true, state: { kind: 'running', run: 1 } });
  expect(() => apply(make(1), letIn, 0)).toThrow('"ready"');
});

test('a task from the queue changes the database after those that were open already', () => {
  const parts = [part('prices', { changesDatabase: true })];
  const early = queued(4, 1, { parts }, 1);
  const open = make(5, { parts }, 2);
  expect(waitsFor(open, [early, open], limits, 3)).toBeNull();
  const entered = apply(early, letIn, 3);
  expect(waitsFor(open, [entered, open], limits, 3)).toBeNull();
  expect(waitsFor(entered, [entered, open], limits, 3)).toContain('task 5');
});

test('an agent that is silent for too long turns the task red', () => {
  const running = play(make(1), start);
  expect(alertOf(running, 10 * MINUTE, 10 * MINUTE, [running])).toBe('grey');
  expect(alertOf(running, 10 * MINUTE, 10 * MINUTE + 1, [running])).toBe('red');
});

test('lgtm may offer to stop a routine question, never the review of proof', () => {
  expect(mayOfferToStopAsking('routine', ['no', 'yes', 'yes', 'yes'])).toBe(true);
  expect(mayOfferToStopAsking('routine', ['yes', 'yes'])).toBe(false);
  expect(mayOfferToStopAsking('routine', ['yes', 'no', 'yes'])).toBe(false);
  expect(mayOfferToStopAsking('proof', ['yes', 'yes', 'yes', 'yes'])).toBe(false);
});

const custom = structuredClone(build);
custom.steps[2]!.tries = 1;
custom.steps.splice(1, 0, { id: 'copy', name: 'Copy', who: 'language-checker', hands_over: 'Text', tries: 2, if_fails: 'plan' });
const loops = {
  ...Object.fromEntries(Object.entries(READY_MADE).flatMap(([id, team]) => [[`${id}, standard`, team], [`${id}, quick`, quick(team)], [`${id}, merged by lgtm`, withMerge(team)], [`${id}, quick, merged by lgtm`, withMerge(quick(team))]])),
  'a custom loop': custom,
  'build, in a loop': withMerge(looped(build, 3)),
  'build, in a loop without the adviser': looped({ ...build, adviser: false }, 3),
  'build, in a loop with a judge': withJudge(looped(build, 3)),
  'research, in a loop': looped(READY_MADE.research!, 2),
};

test.each(Object.entries(loops))('%s: every path is safe', (_name, loop) => {
  expect(loopProblems(loop)).toEqual([]);
  const moves = walk(loop);
  const order = loop.steps.map((step) => step.id);
  const yours = order.indexOf('you');

  for (const { from, event, to } of moves) {
    if (from.step !== to.step && order.indexOf(from.step) <= yours && order.indexOf(to.step) > yours) {
      expect(event.kind).toBe('approved');
    }
    if (event.kind === 'broke') expect(to.step).toBe(from.step);
    if (event.kind === 'misnamed') expect(to.fails).toEqual(from.fails);
    if (typeof loop.rounds === 'number') expect(roundsNow(to).length).toBeLessThanOrEqual(loop.rounds);
    for (const step of loop.steps) expect(to.fails[step.id] ?? 0).toBeLessThanOrEqual(step.tries);
  }

  const canEnd = new Set(['done']);
  for (let size = 0; size !== canEnd.size; ) {
    size = canEnd.size;
    for (const { from, to } of moves) if (canEnd.has(label(to))) canEnd.add(label(from));
  }
  const stuck = moves.map(({ to }) => label(to)).filter((name) => !name.startsWith('abandoned') && !canEnd.has(name));
  expect(stuck).toEqual([]);
});

const remarked = (run: number): TaskEvent => ({ kind: 'remarked', run, why: 'ok', proof: [], list: ['a.ts:1 breaks'] });
const atRemarks = (more: Partial<NewTask> = {}) => play(atYou(more), { kind: 'approved', parts: [] }, start, remarked(4));

test('what an agent found after your yes waits for your choice', () => {
  const task = atRemarks({ loop: withMerge(build) });
  expect(task).toMatchObject({ step: 'review', state: { kind: 'remarks', run: 4 } });
  expect(play(task, { kind: 'went-on' })).toMatchObject({ step: 'lgtm:together', state: { kind: 'ready' } });
  expect(play(task, { kind: 'changes-requested', why: 'x' })).toMatchObject({ step: 'do', state: { kind: 'ready' }, fails: {} });
  expect(play(task, { kind: 'abandoned', why: 'x' }).state.kind).toBe('abandoned');
  expect(play(task, pass(4))).toBe(task);
  for (const event of [start, { kind: 'approved', parts: [] }, { kind: 'retried', why: '' }] as TaskEvent[]) expect(() => play(task, event)).toThrow(NotAllowed);
  expect(() => play(atYou(), { kind: 'went-on' })).toThrow(NotAllowed);
});

test('a step that does not say where a failure goes sends what it found back to the work', () => {
  const loop = structuredClone(build);
  delete loop.steps.at(-1)!.if_fails;
  expect(play(atRemarks({ loop }), { kind: 'changes-requested', why: 'x' }).step).toBe('do');
});

test.each(['docs', 'you'])('what an agent found is always fixed before your check, also when its step goes back to "%s"', (back) => {
  const loop = structuredClone(build);
  loop.steps.splice(4, 0, { id: 'docs', name: 'Docs', who: 'language-checker', hands_over: 'Text', tries: 2 });
  loop.steps.at(-1)!.if_fails = back;
  expect(loopProblems(loop)).toEqual([]);
  const found = play(atYou({ loop }), { kind: 'approved', parts: [], commit: 'c1' }, start, pass(4), start, remarked(5));
  expect(play(found, { kind: 'changes-requested', why: 'x' }).step).toBe('do');
});

test('Quick is Do, Check and your review, without the adviser', () => {
  const loop = quick(build);
  expect(loop.steps.map((step) => step.id)).toEqual(['do', 'check', 'you']);
  expect(loop.adviser).toBe(false);
});

test('a decision can hang under an earlier one, and never under itself or a later one', () => {
  const decided = (text: string, under?: number): TaskEvent => ({ kind: 'decided', text, ...(under !== undefined && { under }) });
  const task = apply(play(make(1), decided('filter in the link'), decided('several genres', 1)), decided('unknown genre', 2), 7);
  expect(task.decisions).toEqual([
    { id: 'd1', text: 'filter in the link', at: 0 },
    { id: 'd2', text: 'several genres', after: 'd1', at: 0 },
    { id: 'd3', text: 'unknown genre', after: 'd2', at: 7 },
  ]);
  expect(() => play(task, decided('new', 9))).toThrow('Task 1 has no decision 9. Give a number from 1 to 3');
  expect(() => play(task, decided('new', 0))).toThrow('There is no decision 0');
  expect(() => play(make(1), decided('new', 1))).toThrow('It has none yet');
  expect(() => play(task, decided('several genres', 2))).toThrow("Decision 2 can't follow from itself");
  expect(() => play(task, decided('filter in the link', 3))).toThrow("Decision 1 was made before decision 3, so it can't follow from it. Nothing changed.");

  expect(play(task, decided('unknown genre', 2))).toBe(task);
  expect(play(task, decided('unknown genre'))).toBe(task);
  expect(play(task, decided('unknown genre', 1)).decisions[2]).toEqual({ id: 'd3', text: 'unknown genre', after: 'd1', at: 7 });
});

test('when your terminal hands over, a part it began counts as finished, and a part it left out can be begun again', () => {
  const works = (number: number, done = false): TaskEvent => ({ kind: 'part-worked', part: number, done });
  const atDo = play(make(1, { parts: [part('p1'), part('p2'), part('p3')] }), start, pass(1), start, works(1), works(2), works(3), works(3, true));
  const handedOver = apply(atDo, { ...pass(2), notDone: [{ part: 'p2', text: 'no time' }] } as TaskEvent, 9);
  expect(handedOver.partWork).toEqual({ p1: { startedAt: 0, doneAt: 9 }, p3: { startedAt: 0, doneAt: 0 } });
  const again = play(handedOver, start, fail(3), start);
  expect(apply(again, works(2), 12).partWork!.p2).toEqual({ startedAt: 12 });
  expect(play(atDo, { ...pass(2), notDone: null } as TaskEvent).partWork).toEqual(atDo.partWork);
});

test('a loop gives the work to an agent and puts code review before your check, and the rest stays', () => {
  const steps = (team = build) => looped(team, 5).steps.map(({ id, who, if_fails }) => [id, who, if_fails]);
  expect(steps()).toEqual([['plan', 'tech-lead', undefined], ['do', 'builder', undefined], ['check', 'lgtm', 'do'], ['review', 'code-reviewer', 'do'], ['you', 'you', 'do']]);
  expect(steps(READY_MADE.research)).toEqual([['plan', 'researcher', undefined], ['do', 'researcher', undefined], ['check', 'lgtm', 'do'], ['you', 'you', 'do'], ['review', 'adviser', 'do']]);
  expect(looped(build, 5)).toMatchObject({ rounds: 5, adviser: true });
  for (const team of Object.values(READY_MADE)) expect(loopProblems(looped(team, 5))).toEqual([]);

  const early = structuredClone(build);
  early.steps = [early.steps[0]!, early.steps[1]!, { ...early.steps[4]!, if_fails: 'do' }, { ...early.steps[2]!, if_fails: 'review' }, early.steps[3]!, { id: 'docs', name: 'Docs', who: 'main', hands_over: 'Text', tries: 2 }];
  expect(steps(early)).toEqual([['plan', 'tech-lead', undefined], ['do', 'builder', undefined], ['check', 'lgtm', 'do'], ['review', 'code-reviewer', 'do'], ['you', 'you', 'do'], ['docs', 'main', undefined]]);
});

test('a team without a check before yours can not have a loop', () => {
  const blind = { ...build, steps: build.steps.filter(({ id }) => id !== 'check') };
  expect(loopedProblem(build)).toBeNull();
  expect(loopedProblem(blind)).toContain('only its checks can say that the goal is reached');
  expect(savingProblems({ ...blind, loop: 5 })).toMatchObject([{ path: ['loop'] }]);
  expect(savingProblems(blind)).toEqual([]);
});

const inLoop = (rounds = 5, more: Partial<NewTask> = {}) => play(make(1, { loop: looped(build, rounds), ...more }), start, pass(1));
const broken = (run: number, ...names: string[]): TaskEvent => ({ kind: 'failed', run, why: 'Failed', proof: [], commit: 'c1', failures: names.map((name) => ({ kind: 'test', name })) });
/** One whole round in which these tests fail. */
const round = (task: Task, ...names: string[]) => play(task, start, pass(task.runs + 1), start, broken(task.runs + 2, ...names));

test('a failed round goes back to Do, keeps what happened, and uses up no tries of its steps', () => {
  const once = round(inLoop(), 'a');
  expect(once).toMatchObject({ step: 'do', state: { kind: 'ready' }, fails: {}, rounds: [{ number: 1, step: 'check', failed: [{ kind: 'test', name: 'a' }], did: 'it works', commit: 'c1' }] });
  expect(once.advice).toBeUndefined();
  expect(roundOf(once)).toEqual({ number: 2, of: 5 });
  const reviewed = play(once, start, pass(4), start, pass(5), start, fail(6));
  expect(reviewed.rounds![1]).toMatchObject({ number: 2, step: 'review', failed: [{ kind: 'review', name: 'Code review', says: 'a test broke' }] });
});

test('the next round waits for the adviser, and no longer than it may', () => {
  const wanted = round(round(inLoop(), 'a'), 'a');
  expect(wanted).toMatchObject({ step: 'do', state: { kind: 'ready' }, advice: { kind: 'asked', ask: 1, byItself: true } });
  expect(wanted.rounds!.at(-1)!.help).toEqual({ rung: 'adviser', answers: [null] });
  // Its time begins when the adviser does.
  const began = 60 * MINUTE;
  expect(waitsFor(wanted, [wanted], limits, began)).toBe('the adviser');
  const asked = play(wanted, { kind: 'advice-moved', ask: 1, errand: { at: began, given: true, agent: { id: 'a', chat: 'c' } } });
  expect(waitsFor(asked, [asked], limits, began + ADVICE_LATE_MS)).toBe('the adviser');
  expect(waitsFor(asked, [asked], limits, began + ADVICE_LATE_MS + 1)).toBeNull();

  const given = play(asked, { kind: 'advised', ask: 1, text: 'try the other way' });
  expect(waitsFor(given, [given], limits, 1)).toBeNull();
  expect(given.rounds!.map(({ help }) => help)).toEqual([undefined, { rung: 'adviser', answers: [{ text: 'try the other way' }] }]);

  const late = apply(asked, start, began + ADVICE_LATE_MS + 1);
  expect(late.advice).toBeUndefined();
  expect(late.rounds!.at(-1)!.help).toEqual({ rung: 'adviser', answers: [{ none: 'No answer in 2 minutes' }] });
  expect(play(late, { kind: 'advised', ask: 1, text: 'too late' })).toBe(late);
  // With room for one agent, its own adviser must not keep the late round from starting.
  expect(waitsFor(asked, [asked], { ...limits, agentsAtOnce: 1 }, began + ADVICE_LATE_MS + 1)).toBeNull();
});

test('an adviser that a loop waits for gets the next place before the steps of other tasks', () => {
  const one = { ...limits, agentsAtOnce: 1 };
  const wanted = round(round(inLoop(), 'a'), 'a');
  const [other, busy] = [make(2), play(make(3), start)];
  expect(waitsFor(wanted, [wanted, other, busy], one, 0)).toBe('the adviser, which waits for one of the 1 agents at work to finish');
  expect(waitsFor(other, [wanted, other], one, 0)).toContain('agents at work');
  expect(waitsFor(other, [wanted, other], limits, 0)).toBeNull();
});

test('the step Judge comes between the checks and code review, only in a loop, and only once', () => {
  const ids = ({ steps }: Pick<typeof build, 'steps'>) => steps.map(({ id }) => id);
  const loop = withJudge(looped(build, 3));
  expect(ids(loop)).toEqual(['plan', 'do', 'check', 'lgtm:judge', 'review', 'you']);
  expect(withJudge(loop)).toBe(loop);
  expect(ids(withJudge(looped(READY_MADE.research!, 3)))).toEqual(['plan', 'do', 'check', 'lgtm:judge', 'you', 'review']);
  expect(withJudge(build)).toBe(build);
});

test('a decision that an agent judges brings the step Judge with it, and only a loop can have one', () => {
  const judged = (text: string) => ({ kind: 'decided', text, judge: true }) as const;
  const task = play(inLoop(), { kind: 'decided', text: 'It is fast' }, judged('The error helps'));
  expect(task.loop.steps.map(({ id }) => id)).toContain('lgtm:judge');
  expect(task.decisions.at(-1)).toMatchObject({ text: 'The error helps', judge: true });
  // The same words again with another mark say who judges it now.
  expect(play(task, judged('It is fast')).decisions[0]).toMatchObject({ judge: true });
  const mine = play(task, { kind: 'decided', text: 'The error helps', mine: true });
  expect(mine.decisions.at(-1)).toMatchObject({ mine: true });
  expect(mine.decisions.at(-1)).not.toHaveProperty('judge');
  // Nothing is left for the judge.
  expect(mine.loop.steps).toEqual(inLoop().loop.steps);
  expect(() => play(make(1), judged('The error helps'))).toThrow('works in no loop, so no agent judges its decisions');
});

/** The same test fails until lgtm asks this. */
function until(rung: Rung): Task {
  let task = round(round(inLoop(9), 'a'), 'a');
  while (task.advice?.kind === 'asked' && (task.advice.rung ?? 'adviser') !== rung) task = round(play(task, { kind: 'advised', ask: task.advice.ask, text: `what the ${task.advice.rung ?? 'adviser'} said` }), 'a');
  return task;
}
const helps = (id: number, agent?: string) => ({ at: 0, given: !!agent, ...(agent && { agent: { id: agent, chat: agent } }) });

test('the same failure takes the next rung in each round, and only after the last one the task stops', () => {
  const facts = until('researcher');
  expect(facts.rounds!.map(({ help }) => help)).toEqual([undefined, { rung: 'adviser', answers: [{ text: 'what the adviser said' }] }, { rung: 'researcher', answers: [null] }]);
  expect(waitsFor(facts, [facts], limits, 0)).toBe('the researcher');
  const ideas = until('brainstorm');
  expect(ideas.advice).toMatchObject({ rung: 'brainstorm', helpers: [helps(0), helps(1), helps(2)] });
  let task = ideas;
  const { ask } = ideas.advice as { ask: number };
  for (const helper of [1, 2, 0]) {
    expect(waitsFor(task, [task], limits, 0)).toBe('the ideas of three agents');
    task = play(task, { kind: 'advised', ask, helper, text: `idea ${helper}` });
  }
  expect(task.rounds!.at(-1)!.help).toEqual({ rung: 'brainstorm', answers: [{ text: 'idea 0' }, { text: 'idea 1' }, { text: 'idea 2' }] });
  expect(task.advice).toBeUndefined();
  expect(waitsFor(task, [task], limits, 0)).toBeNull();
  expect(round(task, 'a').state).toEqual({ kind: 'needs-you', why: 'The same thing failed again after lgtm asked the adviser, the researcher and three agents for new ideas. Failed last: the test "a"' });
  // Something new gets the adviser again.
  expect(round(task, 'b').advice).toMatchObject({ kind: 'asked', byItself: true });
  expect(round(task, 'b').rounds!.at(-1)!.help!.rung).toBe('adviser');
});

test('each agent of a brainstorm has its own time, and what came before the time is over stays', () => {
  const { lateMs } = HELP.brainstorm;
  const ideas = until('brainstorm');
  const { ask } = ideas.advice as { ask: number };
  const moved = (task: Task, helper: number, at: number) => play(task, { kind: 'advice-moved', ask, helper, errand: { ...helps(helper, `a${helper}`), at } });
  const one = { ...limits, agentsAtOnce: 1 };
  const first = moved(ideas, 0, 0);
  // Two more have to begin, so nobody goes on without them, and no step of another task takes their place.
  expect(waitsFor(first, [first], one, lateMs + 1)).toBe('the ideas of three agents');
  const other = make(2);
  expect(waitsFor(other, [first, other], { ...limits, agentsAtOnce: 3 }, 0)).toContain('agents at work');
  const all = moved(moved(play(first, { kind: 'advised', ask, helper: 0, text: 'idea' }), 1, 0), 2, MINUTE);
  expect(waitsFor(all, [all], limits, MINUTE + lateMs)).toBe('the ideas of three agents');
  expect(waitsFor(all, [all], limits, MINUTE + lateMs + 1)).toBeNull();
  const late = apply(play(all, { kind: 'no-advice', ask, helper: 1, why: 'gone' }), start, MINUTE + lateMs + 1);
  expect(late.advice).toBeUndefined();
  expect(late.rounds!.at(-1)!.help!.answers).toEqual([{ text: 'idea' }, { none: 'gone' }, { none: 'No answer in 5 minutes' }]);
  expect(play(late, { kind: 'advised', ask, helper: 2, text: 'too late' })).toBe(late);
  // The same agent can not answer twice.
  expect(play(all, { kind: 'advised', ask, helper: 0, text: 'again' })).toBe(all);
});

test('help whose agent is not installed is left out, and the round says so', () => {
  const broke = (task: Task, ...notInstalled: Rung[]) => play(task, start, pass(task.runs + 1), start, { ...broken(task.runs + 2, 'a'), notInstalled } as TaskEvent);
  const asked = until('researcher');
  const without = broke(broke(inLoop(9)), 'adviser', 'researcher');
  expect(without.rounds!.at(-1)).toMatchObject({ help: { rung: 'brainstorm' }, leftOut: ['adviser', 'researcher'] });
  const stopped = broke(play(asked, { kind: 'no-advice', ask: (asked.advice as { ask: number }).ask, why: 'gone' }), 'brainstorm');
  expect(stopped.state).toEqual({ kind: 'needs-you', why: 'The same thing failed again after lgtm asked the adviser and the researcher. lgtm did not ask tech-lead, because this agent is not installed. Failed last: the test "a"' });
  expect(broke(broke(inLoop(9)), 'adviser', 'researcher', 'brainstorm').state).toEqual({ kind: 'needs-you', why: 'The last rounds brought it no further. lgtm did not ask adviser, researcher and tech-lead, because these agents are not installed. Failed last: the test "a"' });
});

test('an adviser that an older lgtm asked still helps the next round', () => {
  const wanted = until('adviser');
  const { help: _, ...last } = wanted.rounds!.at(-1)!;
  const old: Task = { ...wanted, rounds: wanted.rounds!.with(-1, { ...last, advice: null }) };
  const given = play(old, { kind: 'advised', ask: 1, text: 'try the other way' });
  expect(given.rounds!.at(-1)).toMatchObject({ help: { rung: 'adviser', answers: [{ text: 'try the other way' }] } });
  expect(given.rounds!.at(-1)).not.toHaveProperty('advice');
});

test('a worker that can not do it stops the loop with its reason', () => {
  const stopped = play(inLoop(), start, { ...fail(2), why: 'The list has no dates' } as TaskEvent);
  expect(stopped).toMatchObject({ step: 'do', state: { kind: 'needs-you', why: "builder says that it can't be done. The list has no dates" } });
  expect(stopped.rounds).toBeUndefined();
  expect(stopped.advice).toBeUndefined();
});

test('another try, your changes and work that comes back after your yes begin to count from one, and the record stays', () => {
  const stopped = round(round(inLoop(2), 'a', 'b'), 'a');
  expect(stopped.state).toEqual({ kind: 'needs-you', why: 'Both rounds are used, and the goal is not reached. Failed last: the test "a"' });
  const again = play(stopped, { kind: 'retried', why: '' });
  expect(again).toMatchObject({ step: 'do', state: { kind: 'ready' }, roundsBefore: 2 });
  expect(roundOf(again)).toEqual({ number: 1, of: 2 });
  expect(round(again, 'a')).toMatchObject({ step: 'do', state: { kind: 'ready' }, rounds: [{ number: 1 }, { number: 2 }, { number: 1 }] });

  const yours = (more: Partial<NewTask> = {}) => { const task = round(inLoop(3, more), 'a'); return play(task, start, pass(4), start, pass(5), start, pass(6)); };
  expect(yours()).toMatchObject({ step: 'you', state: { kind: 'your-turn' } });
  expect(play(yours(), { kind: 'changes-requested', why: 'bigger' })).toMatchObject({ step: 'do', roundsBefore: 1 });
  const together = play(yours({ loop: withMerge(looped(build, 3)) }), { kind: 'approved', parts: [] }, start, fail(7));
  expect(together).toMatchObject({ step: 'do', fails: { 'lgtm:together': 1 }, roundsBefore: 1 });
  expect(round(together, 'a').advice).toBeUndefined();
});

import { isDeepStrictEqual } from 'node:util';
import { expect, test } from 'vitest';
import type { Landing } from './landing.ts';
import { type Loop, loopProblems, quick, usesTokens, withMerge } from './loop.ts';
import { READY_MADE } from './ready-made.ts';
import { isWaiting } from './schedule.ts';
import { apply, isOpen, type Part, stepOf, type Task, type TaskEvent } from './task.ts';
import { type Move, type Scene, walk } from './walk.ts';

const part = (id: string, name: string, more: Partial<Part> = {}): Part => ({ id, name, risk: 'low', changesDatabase: false, ...more });

// Both plans use the ids p1 and p2 for other work, and each has a part that needs a yes of its own. One of them is only marked by its change to the database.
const scene: Scene = {
  plans: [
    [part('p1', 'text'), part('p2', 'login', { risk: 'high' })],
    [part('p1', 'payment', { changesDatabase: true }), part('p2', 'text')],
  ],
  commits: [{ commit: 'a', found: [] }, { commit: 'b', found: [part('found', 'keys', { risk: 'high' })] }, { found: [] }],
};

const build = READY_MADE.build!;
const [plan, work, check, yours, review] = build.steps;
// Counting failed tries makes the walk many times larger, and another try reaches the same ways back.
const once = (loop: Loop): Loop => ({ ...loop, steps: loop.steps.map((step) => ({ ...step, tries: 1 })) });
const loops = {
  quick: once(withMerge(quick(build))),
  standard: once(withMerge(build)),
  'pull request': once(withMerge(quick(build), { kind: 'pull-request', then: 'checks', how: 'merge' })),
  'code review before your check': once(withMerge({ ...build, steps: [plan!, work!, review!, check!, yours!] })),
};

const needsItsOwnYes = ({ risk, changesDatabase }: Part) => risk === 'high' || changesDatabase;

/** The names of the rules that a move broke, each once. */
function broken({ steps }: Loop, { commits }: Scene, moves: Move[]): string[] {
  const order = steps.map(({ id }) => id);
  const yourStep = steps.findIndex(({ who }) => who === 'you');
  const rules: Record<string, (move: Move) => boolean> = {
    'a late answer changes nothing': ({ from, event, to }) =>
      // This one only adds to the history, and to the words of a task that you abandoned.
      (event.kind === 'went-out' && isDeepStrictEqual(from, to)) ||
      (event.kind === 'went-out' && from.state.kind === 'abandoned' && to.state.kind === 'abandoned' && stepOf(from).does === 'merge') || !('run' in event) || ((from.state.kind === 'running' || from.state.kind === 'away') && from.state.run === event.run) || to === from,
    'only the commit of your last yes is approved': ({ to, said }) => !isPast(to) || (said.length > 0 && to.approvedCommit === said[0]!.commit),
    'every part has a yes, a high one its own': ({ to, said }) => {
      const found = commits.find(({ commit }) => commit === to.approvedCommit)?.found ?? [];
      return !isPast(to) || [...to.parts, ...found].every((one) =>
        said.some((yes) => yes.part === one.name && yes.commit === to.approvedCommit && (yes.alone || !needsItsOwnYes(one))));
    },
    'only what was tested from your yes is merged': ({ to }) =>
      stepOf(to).does !== 'merge' || !to.testedCommit || to.testedCommit === `tested ${to.approvedCommit}`,
    'only tested work goes to origin': ({ to }) => to.state.kind !== 'away' || (to.approvedCommit !== undefined && to.testedCommit === `tested ${to.approvedCommit}`),
    'the limit of tokens stops only a step that uses some': ({ from, event, to }) => event.kind !== 'over-limit' || to === from || (isWaiting(from) && usesTokens(stepOf(from)) && to.step === from.step),
    'no step starts in the queue': ({ from, to }) =>
      (to.state.kind !== 'queued' || (from.state.kind === 'queued' && to.runs === 0 && to.place.kind === 'none')) &&
      (from.state.kind !== 'queued' || ['queued', 'ready', 'abandoned'].includes(to.state.kind)) &&
      (to.state.kind === 'queued' || to.state.kind === 'abandoned' || to.place.kind !== 'none'),
  };
  const isPast = ({ step, state }: Move['to']) => state.kind === 'done' || order.indexOf(step) > yourStep;
  return Object.keys(rules).filter((name) => !moves.every(rules[name]!));
}

test('only what you approved is merged, on every path', () => {
  expect(Object.values(loops).flatMap(loopProblems)).toEqual([]);
  const found = Object.entries(loops).map(([name, loop]) => [name, broken(loop, scene, walk(loop, scene))]);
  expect(Object.fromEntries(found)).toEqual({ quick: [], standard: [], 'pull request': [], 'code review before your check': [] });
});

const EXPECTED: Record<Task['state']['kind'], TaskEvent['kind'][]> = {
  queued: ['let-in', 'sorted', 'abandoned'],
  ready: ['started'], paused: ['started'],
  running: ['passed', 'failed', 'broke', 'limit-hit'],
  'your-turn': ['approved', 'changes-requested'],
  remarks: ['changes-requested', 'went-on', 'abandoned'],
  'needs-you': ['abandoned'],
  away: ['looked', 'passed', 'failed', 'overtaken', 'closed', 'retried', 'abandoned'],
  done: [], abandoned: [],
};
const expectedIn = (task: Task): TaskEvent['kind'][] => [
  ...EXPECTED[task.state.kind],
  ...(task.state.kind !== 'queued' && isWaiting(task) && usesTokens(stepOf(task)) && !task.oneMoreStep ? ['over-limit' as const] : []),
  ...(task.state.kind !== 'needs-you' ? [] : task.state.over ? ['limit-set' as const, 'limit-lifted' as const, 'one-more-step' as const] : ['retried' as const]),
];

test('work that is merged on this computer never waits at origin', () => {
  for (const landing of [{ kind: 'here' }, { kind: 'push' }] as const) {
    expect(walk(once(withMerge(quick(build), landing)), { plans: [], commits: [{ commit: 'a', found: [] }] }).some(({ to }) => to.state.kind === 'away')).toBe(false);
  }
});

// The walk leaves out what the rules refuse, so a rule that refuses too much would otherwise go unseen.
test('the rules never refuse what must be possible in a state', () => {
  const possible = new Map<Task, Set<string>>();
  for (const { from, event, to } of [...walk(loops.standard, scene), ...walk(loops['pull request'], scene)]) {
    if (!possible.has(from)) possible.set(from, new Set());
    if (to !== from) possible.get(from)!.add(event.kind);
  }
  const missing = [...possible].flatMap(([task, kinds]) => expectedIn(task).filter((kind) => !kinds.has(kind)).map((kind) => `${task.step} ${task.state.kind}: ${kind}`));
  expect([...new Set(missing)]).toEqual([]);
});

const OWN_YES = 'every part has a yes, a high one its own';
const guards: [string, typeof apply, string][] = [
  ['a late answer counts', (task, event, at) =>
    apply(task, 'run' in event && task.state.kind === 'running' ? { ...event, run: task.state.run } : event, at), 'a late answer changes nothing'],
  ['parts change after your yes', (task, event, at) =>
    event.kind === 'parts-set' && isOpen(task) ? { ...task, parts: event.parts } : apply(task, event, at), OWN_YES],
  ['a yes for an older commit counts', (task, event, at) =>
    apply(event.kind === 'approved' && task.state.kind === 'your-turn' ? { ...task, state: { ...task.state, commit: event.commit } } : task, event, at), OWN_YES],
  ['a high part is approved with others', (task, event, at) =>
    event.kind === 'approved' && event.parts.length > 1 ? event.parts.reduce((next, id) => apply(next, { ...event, parts: [id] }, at), task) : apply(task, event, at), OWN_YES],
  ['an older test result is merged', (task, event, at) => {
    const next = apply(task, event, at);
    return next !== task && task.testedCommit && !next.testedCommit ? { ...next, testedCommit: task.testedCommit } : next;
  }, 'only what was tested from your yes is merged'],
  ['an older yes names the commit', (task, event, at) => {
    const next = apply(task, event, at);
    return event.kind === 'approved' && task.approvedCommit ? { ...next, approvedCommit: task.approvedCommit } : next;
  }, 'only the commit of your last yes is approved'],
  ['work that nobody tested goes to origin', (task, event, at) =>
    event.kind === 'sent-away' && !task.testedCommit ? { ...apply({ ...task, testedCommit: 'none' }, event, at), testedCommit: 'none' } : apply(task, event, at), 'only tested work goes to origin'],
  ['a task in the queue starts', (task, event, at) =>
    apply(event.kind === 'started' && task.state.kind === 'queued' ? { ...task, state: { kind: 'ready' } } : task, event, at), 'no step starts in the queue'],
  ['a task leaves the queue without a folder', (task, event, at) =>
    event.kind === 'let-in' ? { ...apply(task, event, at), place: task.place } : apply(task, event, at), 'no step starts in the queue'],
];

// A later change could make the walk blind, and then the test above would pass whatever the rules do.
test.each(guards)('the walk notices when a guard is missing', (without, rules, rule) => {
  const loop = rule === 'only tested work goes to origin' ? loops['pull request'] : loops.standard;
  expect(broken(loop, scene, walk(loop, scene, rules)), without).toContain(rule);
});

test('from origin the work goes back to Do only with a reason, and any new version needs a new yes', () => {
  const landings: Landing[] = [{ kind: 'branch' }, { kind: 'pull-request', then: 'you', how: 'merge' }, { kind: 'pull-request', then: 'checks', how: 'squash' }];
  for (const landing of landings) {
    const loop = withMerge(quick(build), landing);
    const away = walk(once(loop), { plans: [], commits: [{ commit: 'a', found: [] }] }).filter(({ from, to }) => from.state.kind === 'away' && to !== from);
    const ends = (kind: TaskEvent['kind'], change?: true) => [...new Set(away.filter(({ event }) => event.kind === kind && ('change' in event) === !!change).map(({ to }) => `${to.step} ${to.state.kind}`))];
    expect(ends('passed')).toEqual(['lgtm:merge done']);
    expect(ends('closed')).toEqual(['lgtm:merge abandoned']);
    expect(ends('overtaken')).toEqual(['lgtm:together ready']);
    expect(ends('retried', true)).toEqual(['do ready']);
    expect(ends('retried')).toEqual([]);
  }
});

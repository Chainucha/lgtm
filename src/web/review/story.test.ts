import { expect, test } from 'vitest';
import { quick, type Step } from '../../core/loop.ts';
import type { Go, PathLine } from '../../core/path.ts';
import { READY_MADE } from '../../core/ready-made.ts';
import { cameTo, modelNote, modelProblem, roundsHead, type Route, sayLine, sayModel, sayStep, stateOf, triesOf, wentBack, whyAgain } from './story.ts';

const MINUTE = 60_000;
const NOW = new Date(2026, 11, 25, 14, 5).getTime();
const loop: Step[] = quick(READY_MADE.build!).steps;

/** "check failed 1 do" is a first failed try that went back to Do. */
function route(goes: string[], more: Partial<Route> = {}): Route {
  const path: PathLine[] = goes.map((text, i) => {
    const [step = '', went, ...rest] = text.replace('sent back', 'sent-back').split(' ');
    const from = NOW - (goes.length - i) * 12 * MINUTE;
    const to = from + 12 * MINUTE;
    const go: Go = went === 'failed' ? { step, from, to, went, tryNo: Number(rest[0]), back: rest[1] ?? null }
      : went === 'sent-back' ? { step, from, to, went: 'sent back', back: rest[0] ?? null }
        : went === 'now' ? { step, from, went } : { step, from, to, went: 'passed' };
    return { at: from, what: 'words', why: '', proof: [], go };
  });
  const at = loop.findIndex(({ id }) => id === path.at(-1)?.go?.step);
  const steps = loop.map(({ name, who }, i) => ({ name, who, state: i < at ? 'past' as const : i === at ? 'now' as const : 'next' as const }));
  return { path, loop, steps, state: 'running', waits: false, pausedUntil: null, ...more };
}
const words = (one: Route) => loop.map((_, i) => [stateOf(one, i, NOW).text, triesOf(one, i)]);

const failedOnce = route(['do passed', 'check failed 1 do', 'do passed', 'check passed', 'you now'], { state: 'your-turn' });

test.each<[string[], string]>([
  [['do passed', 'check passed', 'you now'], ''],
  [['do passed', 'check failed 1 do', 'do now'], 'Check failed once, so Do ran again.'],
  [['do passed', 'check failed 1 do'], 'Check failed once.'],
  [['do passed', 'check failed 1 do', 'do passed', 'check failed 2 do', 'do now'], 'Check failed 2 times. Do ran 3 times.'],
  [['do passed', 'check passed', 'you sent back do', 'do now'], 'You asked for changes once, so Do ran again.'],
  [['do passed', 'check failed 1 do', 'do passed', 'check passed', 'you sent back do', 'do now'], 'Check failed once, so Do ran again. You asked for changes once, so Do ran again.'],
  [['do passed', 'check failed 1 do', 'do passed', 'check failed 2 do', 'do passed', 'check passed', 'you sent back do', 'do now'], 'Check failed 2 times. You asked for changes once. Do ran 4 times.'],
  [['do passed', 'check sent back do', 'do now'], 'Check found something to fix once, so Do ran again.'],
  [['do failed 1', 'do now'], 'Do failed once, so Do ran again.'],
])('%j is told in one look', (goes, text) => {
  expect(whyAgain(route(goes))).toBe(text);
});

test('in a loop the rounds are limited, and not the tries of a step that looks at the work', () => {
  const rounds = { of: 5, reached: null, failed: [] };
  const fresh = route(['do now'], { rounds });
  expect([triesOf(fresh, 0), triesOf(fresh, 1)]).toEqual([triesOf(route(['do now']), 0), 'up to 5 rounds']);
  expect(sayStep(fresh, 1, NOW)).toContain('If it fails, back to Do for the next round.');
  expect(triesOf(route(['do now'], { rounds: { ...rounds, of: 'auto' } }), 1)).toBe('rounds on auto');
  const twice = route(['do passed', 'check failed 1 do', 'do passed', 'check failed 2 do', 'do passed', 'check failed 3 do', 'do now'], { rounds });
  expect(triesOf(twice, 1)).toBe('failed 3 times');
  const line = twice.path[5]!;
  expect(sayLine({ ...line, go: { ...line.go!, round: 3 } as Go }, loop)).toContain('round 3');
});

test.each([
  ['Round 2 of 5', 2, null, [1]],
  ['The goal was reached in round 3 of 5', null, 3, [1, 2]],
  ['Stopped after round 2 of 5', null, null, [1, 2]],
  ['Up to 5 rounds on its own', null, null, []],
])('the rounds say "%s"', (text, now, reached, failed) => {
  expect(roundsHead({ of: 5, reached, failed: failed.map((number) => ({ number, at: number, step: 'Check', failed: ['test a'], did: '', isOld: false })) }, now)).toBe(text);
});

test.each([
  ['Round 4, auto', 4, null, [1, 2, 3]],
  ['The goal was reached in round 4', null, 4, [1, 2, 3]],
  ['Stopped after round 2', null, null, [1, 2]],
  ['Rounds on its own, until the goal is reached', null, null, []],
])('the rounds on auto say "%s"', (text, now, reached, failed) => {
  expect(roundsHead({ of: 'auto', reached, failed: failed.map((number) => ({ number, at: number, step: 'Check', failed: ['test a'], did: '', isOld: false })) }, now)).toBe(text);
});

test('a finished step says only what is not normal, and the line it went back over is known', () => {
  expect(words(failedOnce)).toEqual([['2nd run', ''], ['', 'failed 1\u00a0of\u00a02'], ['Your turn', 'if you want changes']]);
  expect(loop.map((_, i) => wentBack(failedOnce, i))).toEqual([false, true, false]);
  expect(wentBack(route(['do passed', 'check failed 2', 'check now']), 1)).toBe(false);
  expect(words(route(['do passed', 'check passed', 'you sent back do', 'do now']))).toEqual([['Now, 12 min', ''], ['', '2 tries'], ['', 'you asked once']]);
});

test('in the flowchart an arrow is solid where work went, also after it went back, and dashed where it can still go', () => {
  const arrows = (one: Route) => loop.flatMap(({ name, if_fails }, i) => [
    ...(i ? [`${loop[i - 1]!.name} to ${name}: ${cameTo(one, i) ? 'solid' : 'dashed'}`] : []),
    ...(if_fails ? [`${name} back to ${loop.find(({ id }) => id === if_fails)!.name}: ${wentBack(one, i) ? 'solid' : 'dashed'}`] : []),
  ]);
  expect(arrows(route(['do passed', 'check failed 1 do', 'do now']))).toEqual(['Do to Check: solid', 'Check back to Do: solid', 'Check to You check: dashed', 'You check back to Do: dashed']);
  expect(arrows(route(['do now']))).toEqual(['Do to Check: dashed', 'Check back to Do: dashed', 'Check to You check: dashed', 'You check back to Do: dashed']);
});

test.each<[Partial<Route>, string, string]>([
  [{ state: 'running' }, 'Now, 12 min', 'text-text'],
  [{ state: 'needs-you' }, 'Stopped', 'text-red'],
  [{ state: 'your-turn' }, 'Your turn', 'text-amber'],
  [{ state: 'remarks' }, 'Your choice', 'text-amber'],
  [{ state: 'ready' }, 'Starts next', 'text-text'],
  [{ state: 'ready', waits: true }, 'Waits', 'text-text'],
  [{ state: 'paused', waits: true, pausedUntil: NOW + MINUTE }, 'Paused until 14:06', 'text-text'],
  [{ state: 'abandoned' }, 'Abandoned here', 'text-dim'],
])('the step it is on says %j', (more, text, tone) => {
  expect(stateOf(route(['do passed', 'check now'], more), 1, NOW)).toEqual({ text, tone });
});

test('without the drawing every step says the same in words', () => {
  expect(loop.map((_, i) => sayStep(failedOnce, i, NOW))).toEqual([
    'Step 1 of 3. Done, 2nd run. If it fails, it is tried again, 2 tries.',
    'Step 2 of 3. Done. Failed once. If it fails, back to Do, 2 tries.',
    'Step 3 of 3. Your turn. If you want changes, back to Do.',
  ]);
});

test('a result says how long it took, and everything else keeps its own words', () => {
  const said = failedOnce.path.map((line) => sayLine(line, loop));
  expect(said).toEqual(['Do passed, 12 min', 'Check failed, try 1 of 2, 12 min', 'Do passed, 12 min', 'Check passed, 12 min', 'words']);
  expect(sayLine({ ...failedOnce.path[0]!, go: null }, loop)).toBe('words');
  const paused = { ...failedOnce.path[0]!, go: null, what: `Do paused until ${new Date(NOW + 24 * 60 * MINUTE).toISOString()}` };
  expect(sayLine(paused, loop)).toMatch(/^Do paused until (26 Dec, )?14:05$/);
});

test('a choice of a model says only what the list beside it does not', () => {
  const auto = { by: 'team', name: 'sonnet' } as const;
  const refused = { ...auto, refused: 'The planner chose haiku, but the part "Payment" is high risk' };
  const note = (more: Partial<Parameters<typeof modelNote>[0]>, isPast = false) => modelNote({ step: 'review', auto, yours: null, now: null, ...more }, isPast);
  expect(note({})).toBe('');
  expect(note({ auto: refused })).toBe('The planner chose haiku, but the part "Payment" is high risk.');
  expect(note({ auto: refused, yours: 'haiku' })).toBe('Without your choice: sonnet, from the team.');
  expect(note({ now: { by: 'default' } })).toBe("It runs now with Claude's own default. A change counts from the next try.");
  expect(note({}, true)).toBe('This step is over. A change counts only when it runs again.');
});

test('a choice that was not saved says so, until the page has it all the same', () => {
  const problem = 'The disk is full';
  expect(modelProblem({ model: 'haiku', problem }, null)).toBe('haiku was not saved. The disk is full');
  expect(modelProblem({ model: null, problem }, 'haiku')).toBe('Your change was not saved. The disk is full');
  expect([modelProblem({ model: 'haiku', problem }, 'haiku'), modelProblem({ model: 'haiku' }, null), modelProblem(undefined, null)]).toEqual(['', '', '']);
});

test('a try that is over names the model that ran, and its start does not say it too', () => {
  const [passed] = route(['do passed']).path as [PathLine];
  const model = { by: 'planner', name: 'opus', ran: 'claude-opus-5-6' } as const;
  expect(sayModel({ ...passed, model })).toBe("Opus 5.6, the planner's choice.");
  expect(sayModel({ ...passed, model: { by: 'default', refused: 'Why not' } })).toBe("Claude's own default. Why not.");
  expect(sayModel({ ...passed, go: null, model: { by: 'you', name: 'opus' } })).toBe('');
  expect(sayModel(passed)).toBe('');
});

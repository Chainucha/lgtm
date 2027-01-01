import { expect, test } from 'vitest';
import type { CheckResult, Evidence, ShowsResult } from './proof.ts';
import { errorLinesOf } from './error-lines.ts';
import type { Help, Rung } from './help.ts';
import { MOST_ROUNDS } from './loop.ts';
import { afterRound, type Failure, failedWords, missing, MOST_ON_AUTO, type Next, type Round } from './rounds.ts';
import type { Decision } from './task.ts';

const named = (kind: Failure['kind']) => (name: string): Failure => ({ kind, name });
const [t, decision] = [named('test'), named('decision')];
const [X, Y] = [named('criterion')('2. x'), named('criterion')('3. y')];
const [A, B, C] = [t('a'), t('b'), t('c')];
const types = (output: string): Failure => ({ kind: 'check', name: 'Types', errors: errorLinesOf(output) });
const review: Failure = { kind: 'review', name: 'Code review', says: 'the filter drops a row' };
/** What lgtm asked after a round, when it ends with one of these, and its help came. */
const [asked, facts, ideas] = ['adviser', 'researcher', 'brainstorm'] as const;
type Rounds = (Failure | Rung)[][];
const came = (rung: Rung): Help => ({ rung, answers: [{ text: 'try the other way' }] });
const roundsOf = (all: Rounds): Round[] => all.map((items, i) => {
  const rung = items.find((one) => typeof one === 'string');
  return { number: i + 1, at: 0, did: 'tried it', step: items.includes(review) ? 'review' : 'check', failed: items.filter((one) => typeof one !== 'string'), ...(rung && { help: came(rung) }) };
});
const next = (...input: Parameters<typeof afterRound>) => afterRound(...input).next;

test.each<[string, Rounds, Next, number?]>([
  ['the first round that fails', [[A]], 'go on'],
  ['the only round', [[A]], 'used up', 1],
  ['the last round, also when it is the same again', [[A], [A, asked], [A]], 'used up', 3],
  ['the same test fails twice', [[A], [A]], 'adviser'],
  ['one of two tests is fixed', [[A, B], [A]], 'go on'],
  ['one is fixed and another one breaks', [[A, B], [A, C]], 'adviser'],
  ['one more fails', [[A], [A, B]], 'adviser'],
  ['something else fails', [[A], [B]], 'adviser'],
  ['a failure comes back after a better round', [[A], [A, B, asked], [A]], 'researcher'],
  ['going in circles', [[A, B], [A, B, C], [A, B]], 'adviser'],
  ['the same after the advice', [[A], [A, asked], [A]], 'researcher'],
  ['the same after the facts', [[A], [A, asked], [A, facts], [A]], 'brainstorm'],
  ['the same after the ideas', [[A], [A, asked], [A, facts], [A, ideas], [A]], 'same again'],
  ['the same again, and another one with it', [[A], [A, asked], [A, facts], [A, ideas], [A, B]], 'same again'],
  ['something new after all of them', [[A], [A, asked], [A, facts], [A, ideas], [B]], 'adviser'],
  ['progress after the facts takes no help', [[A, B], [A, B, asked], [A, B, facts], [A]], 'go on'],
  ['the same one is still there after that progress', [[A, B], [A, B, asked], [A, B, facts], [A], [A]], 'brainstorm'],
  ['a failure that had the facts and never the advice', [[A], [A, asked], [A, B, facts], [B], [B]], 'adviser'],
  ['and then the ideas, because it had the facts', [[A], [A, asked], [A, B, facts], [B], [B, asked], [B]], 'brainstorm'],
  ['a failure comes back after something else had its help', [[A], [A, asked], [B, asked], [A]], 'researcher'],
  ['one of the two it was asked about, after a better round', [[A, B], [A, B, asked], [A], [A]], 'researcher'],
  ['something else after the advice', [[A], [A, asked], [B]], 'adviser'],
  ['better after the advice', [[A, B], [A, B, asked], [A]], 'go on'],
  ['the checks pass now and code review fails', [[A], [review]], 'go on'],
  ['the checks pass now, and a criterion is not met at the first look', [[A], [X]], 'go on'],
  ['the same criterion is not met twice', [[X], [X]], 'adviser'],
  ['the same criterion again, with a failed test between', [[X], [A, asked], [X]], 'adviser'],
  ['the same criterion after the advice and a failed test', [[X], [X, asked], [A, asked], [X]], 'brainstorm'],
  ['another criterion is not met', [[X], [Y]], 'adviser'],
  ['one of two criteria is met now', [[X, Y], [Y]], 'go on'],
  ['a criterion is not met after a failed review', [[review], [X]], 'adviser'],
  ['two failed reviews in a row', [[review], [review]], 'adviser'],
  ['a third failed review, after the advice', [[review], [review, asked], [review]], 'go on'],
  ['a fourth one', [[review], [review, asked], [review], [review]], 'adviser'],
  ['a fifth one', [[review], [review, asked], [review], [review, asked], [review]], 'go on'],
  ['the last round, also when only the review failed', [[review], [review, asked], [review]], 'used up', 3],
  ['a failed review between two failures of the same test', [[A], [A, asked], [review], [A]], 'researcher'],
  ['two failed reviews with a failed check between them', [[review], [A, asked], [review]], 'go on'],
  ['the checks break after a failed review', [[review], [A]], 'adviser'],
  ['the same message of a check without tests', [[types('x')], [types('x'), asked], [types('x')]], 'researcher'],
  ['another message of a check without tests', [[types('x')], [types('x'), asked], [types('y')]], 'adviser'],
  ['fewer errors in a check without tests', [[types('error a\nerror b\nerror c')], [types('error b\nerror c')]], 'go on'],
  ['fewer errors after the advice', [[types('error a\nerror b')], [types('error a\nerror b'), asked], [types('error b')]], 'go on'],
  ['fewer errors, and one of a new kind', [[types('error a\nerror b\nerror c')], [types('error b\nerror d')]], 'adviser'],
  ['fewer errors, and a test that fails now', [[types('error a\nerror b')], [types('error a'), A]], 'adviser'],
  ['fewer checks fail, with another message', [[types('x'), A], [types('y')]], 'go on'],
  ['the same decision without proof', [[decision('1. calm')], [decision('1. calm')]], 'adviser'],
  ...(['decision', 'criterion', 'picture', 'folder'] as const).map((kind): [string, Rounds, Next] => {
    const one = named(kind)('x');
    return [`nothing to look up after the advice, because only a ${kind} failed`, [[one], [one, asked], [one]], 'brainstorm'];
  }),
  ['something to look up after the advice, because a check failed too', [[types('x'), X], [types('x'), X, asked], [types('x'), X]], 'researcher'],
  ['a skipped researcher does not count as asked', [[A, X], [A, X, asked], [X], [X, ideas], [A, X]], 'researcher'],
])('%s', (_name, all, wanted, most = 9) => {
  const rounds = roundsOf(all);
  expect(next(rounds, most, true)).toBe(wanted);
  // Without an adviser only the number of rounds ends a row of failed reviews.
  const isReviewLast = all.at(-1)!.includes(review);
  const isHelp = wanted !== 'go on' && wanted !== 'used up';
  expect(next(rounds, most, false)).toBe(!isHelp ? wanted : isReviewLast ? 'go on' : 'no adviser');
});

test('on auto the same things stop a loop, and after them only the last safety does', () => {
  expect(next(roundsOf([[A], [A, asked], [A, facts], [A, ideas], [A]]), 'auto', true)).toBe('same again');
  expect(next(roundsOf([[A], [A]]), 'auto', true)).toBe('adviser');
  expect(next(roundsOf([[A], [A]]), 'auto', false)).toBe('no adviser');
  // Always something else, so that nothing ever counts as the same again.
  const many = (count: number) => roundsOf(Array.from({ length: count }, (_, i) => [t(`test ${i}`)]));
  expect(next(many(MOST_ROUNDS + 5), 'auto', true)).toBe('adviser');
  expect([next(many(MOST_ON_AUTO - 1), 'auto', true), next(many(MOST_ON_AUTO), 'auto', true)]).toEqual(['adviser', 'used up']);
});

test.each<[string, Help, Next]>([
  ['that came late is not asked again', { rung: asked, answers: [{ none: 'No answer in 2 minutes' }] }, 'researcher'],
  ['that is still on its way is not asked again', { rung: asked, answers: [null] }, 'researcher'],
  ['that never began is asked now', { rung: asked, answers: [{ none: 'over the limit', unasked: true }] }, 'adviser'],
  ['of which one never began counts as asked', { rung: ideas, answers: [{ none: 'gone' }, { none: 'over the limit', unasked: true }] }, 'adviser'],
])('help %s', (_name, help, wanted) => {
  const rounds = roundsOf([[A], [A], [A]]);
  rounds[1]!.help = help;
  expect(next(rounds, 9, true)).toBe(wanted);
});

test('a loop that gets no help at all still ends', () => {
  const rounds = roundsOf([[A]]);
  const asks: Next[] = [];
  for (;;) {
    rounds.push({ ...rounds[0]!, number: rounds.length + 1 });
    const after = next(rounds, 'auto', true);
    asks.push(after);
    if (after !== 'adviser' && after !== 'researcher' && after !== 'brainstorm') break;
    rounds.at(-1)!.help = { rung: after, answers: [{ none: 'gone' }] };
  }
  expect(asks).toEqual(['adviser', 'researcher', 'brainstorm', 'same again']);
});

test('failed reviews ask the adviser again when nothing came from it, also when an older lgtm asked', () => {
  for (const nothing of [{ help: { rung: asked, answers: [{ none: 'gone' }] } }, { advice: null }]) {
    const reviews = roundsOf([[review], [review], [review]]);
    Object.assign(reviews[1]!, nothing);
    expect(next(reviews, 9, true)).toBe('adviser');
  }
  const old = roundsOf([[A], [A], [A]]);
  old[1]!.advice = 'try the other way';
  expect(next(old, 9, true)).toBe('researcher');
});

test.each<[string, Rounds, Rung[], ReturnType<typeof afterRound>]>([
  ['the next one is asked instead', [[A], [A]], [asked], { next: facts, had: [], leftOut: [asked] }],
  ['one that is not its turn is not named', [[A], [A]], [ideas], { next: asked, had: [], leftOut: [] }],
  ['the last one', [[A], [A, asked], [A, facts], [A]], [ideas], { next: 'same again', had: [asked, facts], leftOut: [ideas] }],
  ['all of them', [[A], [A]], [asked, facts, ideas], { next: 'nobody', had: [], leftOut: [asked, facts, ideas] }],
  ['after failed reviews only the adviser counts', [[review], [review]], [asked], { next: 'go on', had: [], leftOut: [asked] }],
])('help without its agent: %s', (_name, all, notInstalled, after) => {
  expect(afterRound(roundsOf(all), 9, true, notInstalled)).toEqual(after);
});

test('a failed test whose output has nothing to look up skips the researcher, and says so', () => {
  const after = (all: Rounds, notInstalled: Rung[] = []) => afterRound(roundsOf(all), 9, true, notInstalled, false);
  expect(after([[A], [A]])).toEqual({ next: asked, had: [], leftOut: [] });
  expect(after([[A], [A, asked], [A]])).toEqual({ next: ideas, had: [asked], leftOut: [], noFacts: true });
  expect(after([[A], [A, asked], [A]], [facts])).toEqual({ next: ideas, had: [asked], leftOut: [], noFacts: true });
  expect(after([[A], [A, asked], [A, ideas], [A]])).toEqual({ next: 'same again', had: [asked, ideas], leftOut: [], noFacts: true });
});

const check = (more: Partial<CheckResult> = {}): CheckResult => ({ name: 'Tests', command: 'npm test', ok: true, seconds: 1, log: '', end: '', ...more });
const shown = (id: string, kind: ShowsResult['kind'], result: ShowsResult['result'], what = 'x'): ShowsResult => ({ decision: id, kind, what, result, note: '', pictures: [] });
const seen = (checks: CheckResult[], shows: ShowsResult[] = [], more: Partial<Evidence> = {}): Evidence => ({ run: 1, at: 0, version: 'v1', steady: true, checks, shows, ...more });
const decisions = [{ id: 'd1', text: 'Keep the filter\nin the link' }, { id: 'd2', text: 'It feels calm', mine: true as const }];
const proven = shown('d1', 'test', 'passed');

test.each<[string, Evidence, Failure[], string?, Decision[]?]>([
  ['nothing, when a test shows the decision and the other one is yours', seen([check()], [proven]), []],
  ['nothing, when a picture shows it', seen([check()], [shown('d1', 'page', 'passed', '/')]), []],
  ['a decision that nothing shows', seen([check()]), [decision('1. Keep the filter')]],
  ['nothing for an answer to a question', seen([check()], [proven]), [], undefined, [...decisions, { id: 'd3', text: 'Yes', answers: 'May I?' }]],
  ['an answer whose own test failed', seen([check()], [proven, shown('d3', 'test', 'failed')]), [decision('3. Yes')], undefined, [...decisions, { id: 'd3', text: 'Yes', answers: 'May I?' }]],
  ['a decision whose test did not run', seen([check()], [shown('d1', 'test', 'missing')]), [decision('1. Keep the filter')]],
  ['the names of the failed tests, and not the check they are in', seen([check({ ok: false, tests: { passed: 1, failed: 2, names: ['a', 'b'] } })], [proven]), [A, B]],
  ['a check without tests, and no decision that only its tests could show', seen([check({ ok: false, end: 'broke in 3 s' })], [shown('d1', 'test', 'missing')]), [{ kind: 'check', name: 'Tests', errors: errorLinesOf('broke in 9 s') }]],
  ['a page that did not open', seen([check()], [proven, shown('d2', 'page', 'failed', '/list')]), [{ kind: 'picture', name: 'page /list' }]],
  ['a test that failed in a check that passed', seen([check()], [shown('d1', 'test', 'failed')]), [decision('1. Keep the filter')]],
  ['files that changed while the checks ran', seen([check()], [proven], { steady: false }), [{ kind: 'folder', name: 'Files changed while the checks ran' }]],
  ['files that changed later', seen([check()], [proven]), [{ kind: 'folder', name: 'Files changed after the checks' }], 'v2'],
])('missing is %s', (_name, evidence, all, version, known = decisions) => {
  expect(missing(known, evidence, version)).toEqual(all);
});

test('a long list of failures is cut and says so', () => {
  expect(failedWords([A, decision('1. Keep'), review])).toBe('the test "a", no proof for decision 1. Keep, Code review: the filter drops a row');
  expect(failedWords([A, B, C], 2)).toBe('the test "a", the test "b", and 1 more');
});

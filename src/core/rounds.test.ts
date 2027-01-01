import { expect, test } from 'vitest';
import type { CheckResult, Evidence, ShowsResult } from './proof.ts';
import { errorLinesOf } from './error-lines.ts';
import { MOST_ROUNDS } from './loop.ts';
import { afterRound, type Failure, failedWords, missing, MOST_ON_AUTO, type Next, type Round } from './rounds.ts';
import type { Decision } from './task.ts';

const named = (kind: Failure['kind']) => (name: string): Failure => ({ kind, name });
const [t, decision] = [named('test'), named('decision')];
const [A, B, C] = [t('a'), t('b'), t('c')];
const types = (output: string): Failure => ({ kind: 'check', name: 'Types', errors: errorLinesOf(output) });
const review: Failure = { kind: 'review', name: 'Code review', says: 'the filter drops a row' };
/** The adviser was asked after a round that ends with `asked`. */
const asked = 'asked';
type Rounds = (Failure | typeof asked)[][];
const roundsOf = (all: Rounds): Round[] => all.map((items, i) => ({
  number: i + 1, at: 0, did: 'tried it', step: items.includes(review) ? 'review' : 'check', failed: items.filter((one) => one !== asked), ...(items.includes(asked) && { advice: 'try the other way' }),
}));

test.each<[string, Rounds, Next, number?]>([
  ['the first round that fails', [[A]], 'go on'],
  ['the only round', [[A]], 'used up', 1],
  ['the last round, also when it is the same again', [[A], [A, asked], [A]], 'used up', 3],
  ['the same test fails twice', [[A], [A]], 'ask'],
  ['one of two tests is fixed', [[A, B], [A]], 'go on'],
  ['one is fixed and another one breaks', [[A, B], [A, C]], 'ask'],
  ['one more fails', [[A], [A, B]], 'ask'],
  ['something else fails', [[A], [B]], 'ask'],
  ['a failure comes back after a better round', [[A], [A, B, asked], [A]], 'same again'],
  ['going in circles', [[A, B], [A, B, C], [A, B]], 'ask'],
  ['the same after the advice', [[A], [A, asked], [A]], 'same again'],
  ['one of the two it was asked about, after a better round', [[A, B], [A, B, asked], [A], [A]], 'same again'],
  ['something else after the advice', [[A], [A, asked], [B]], 'ask'],
  ['better after the advice', [[A, B], [A, B, asked], [A]], 'go on'],
  ['the checks pass now and code review fails', [[A], [review]], 'go on'],
  ['two failed reviews in a row', [[review], [review]], 'ask'],
  ['a third failed review, after the advice', [[review], [review, asked], [review]], 'go on'],
  ['a fourth one', [[review], [review, asked], [review], [review]], 'ask'],
  ['a fifth one', [[review], [review, asked], [review], [review, asked], [review]], 'go on'],
  ['the last round, also when only the review failed', [[review], [review, asked], [review]], 'used up', 3],
  ['a failed review between two failures of the same test', [[A], [A, asked], [review], [A]], 'same again'],
  ['two failed reviews with a failed check between them', [[review], [A, asked], [review]], 'go on'],
  ['the checks break after a failed review', [[review], [A]], 'ask'],
  ['the same message of a check without tests', [[types('x')], [types('x'), asked], [types('x')]], 'same again'],
  ['another message of a check without tests', [[types('x')], [types('x'), asked], [types('y')]], 'ask'],
  ['fewer errors in a check without tests', [[types('error a\nerror b\nerror c')], [types('error b\nerror c')]], 'go on'],
  ['fewer errors after the advice', [[types('error a\nerror b')], [types('error a\nerror b'), asked], [types('error b')]], 'go on'],
  ['fewer errors, and one of a new kind', [[types('error a\nerror b\nerror c')], [types('error b\nerror d')]], 'ask'],
  ['fewer errors, and a test that fails now', [[types('error a\nerror b')], [types('error a'), A]], 'ask'],
  ['fewer checks fail, with another message', [[types('x'), A], [types('y')]], 'go on'],
  ['the same decision without proof', [[decision('1. calm')], [decision('1. calm')]], 'ask'],
])('%s', (_name, all, next, most = 9) => {
  const rounds = roundsOf(all);
  expect(afterRound(rounds, most, true)).toBe(next);
  // Without an adviser only the number of rounds ends a row of failed reviews.
  const isReviewLast = all.at(-1)!.includes(review);
  expect(afterRound(rounds, most, false)).toBe(next === 'ask' || next === 'same again' ? (isReviewLast ? 'go on' : 'no adviser') : next);
});

test('on auto the same things stop a loop, and after them only the last safety does', () => {
  expect(afterRound(roundsOf([[A], [A, asked], [A]]), 'auto', true)).toBe('same again');
  expect(afterRound(roundsOf([[A], [A]]), 'auto', true)).toBe('ask');
  expect(afterRound(roundsOf([[A], [A]]), 'auto', false)).toBe('no adviser');
  // Always something else, so that nothing ever counts as the same again.
  const many = (count: number) => roundsOf(Array.from({ length: count }, (_, i) => [t(`test ${i}`)]));
  expect(afterRound(many(MOST_ROUNDS + 5), 'auto', true)).toBe('ask');
  expect([afterRound(many(MOST_ON_AUTO - 1), 'auto', true), afterRound(many(MOST_ON_AUTO), 'auto', true)]).toEqual(['ask', 'used up']);
});

test('an adviser that gave nothing may be asked again', () => {
  const rounds = roundsOf([[A], [A], [A]]);
  rounds[1]!.advice = null;
  expect(afterRound(rounds, 9, true)).toBe('ask');
  const reviews = roundsOf([[review], [review], [review]]);
  reviews[1]!.advice = null;
  expect(afterRound(reviews, 9, true)).toBe('ask');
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

import { expect, test } from 'vitest';
import type { CheckResult, Evidence, ShowsResult } from './proof.ts';
import { afterRound, type Failure, failedWords, missing, type Next, plainMessage, type Round } from './rounds.ts';
import type { Decision } from './task.ts';

const named = (kind: Failure['kind']) => (name: string): Failure => ({ kind, name });
const [t, decision] = [named('test'), named('decision')];
const [A, B, C] = [t('a'), t('b'), t('c')];
const types = (says: string): Failure => ({ kind: 'check', name: 'Types', says });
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
  ['a third failed review, after the advice', [[review], [review, asked], [review]], 'same again'],
  ['two failed reviews with a failed check between them', [[review], [A, asked], [review]], 'go on'],
  ['the checks break after a failed review', [[review], [A]], 'ask'],
  ['the same message of a check without tests', [[types('x')], [types('x'), asked], [types('x')]], 'same again'],
  ['another message of a check without tests', [[types('x')], [types('x'), asked], [types('y')]], 'ask'],
  ['fewer checks fail, with another message', [[types('x'), A], [types('y')]], 'go on'],
  ['the same decision without proof', [[decision('1. calm')], [decision('1. calm')]], 'ask'],
])('%s', (_name, all, next, most = 9) => {
  const rounds = roundsOf(all);
  expect(afterRound(rounds, most, true)).toBe(next);
  expect(afterRound(rounds, most, false)).toBe(next === 'ask' || next === 'same again' ? 'no adviser' : next);
});

test('an adviser that gave nothing was asked all the same', () => {
  const rounds = roundsOf([[A], [A], [A]]);
  rounds[1]!.advice = null;
  expect(afterRound(rounds, 9, true)).toBe('same again');
});

test.each([
  ['numbers and durations', 'src/a.ts(12,3): error TS2322 after 1.25 s', 'src/a.ts(14,9): error TS2322 after 980 ms'],
  ['ports and times', '2026-12-31T10:00:01Z http://localhost:4310 refused', '2027-01-01T23:59:59Z http://localhost:4320 refused'],
  ['temporary folders', String.raw`open C:\Users\me\AppData\Local\Temp\lgtm-aB3x\out.txt failed`, String.raw`open C:\Users\me\AppData\Local\Temp\lgtm-Zz9q\out.txt failed`],
  ['temporary folders on other systems', 'open /tmp/x-1a/out failed', 'open /var/folders/zz/T/x-9/out failed'],
  ['ids and colours', '\u001B[31mcommit 1a2b3c4d5e\u001B[39m broke', 'commit 9f8e7d6c5b broke'],
])('two messages are the same without their %s', (_name, one, other) => {
  expect(plainMessage(one)).toBe(plainMessage(other));
});

test('two messages with other words or another error code stay different', () => {
  expect(plainMessage('error TS2322 in a.ts')).not.toBe(plainMessage('error TS2345 in a.ts'));
  expect(plainMessage('list is empty')).not.toBe(plainMessage('link is empty'));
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
  ['a check without tests, and no decision that only its tests could show', seen([check({ ok: false, end: 'broke in 3 s' })], [shown('d1', 'test', 'missing')]), [{ kind: 'check', name: 'Tests', says: 'broke in <n>' }]],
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

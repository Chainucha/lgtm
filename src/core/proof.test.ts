import { expect, test } from 'vitest';
import { type CheckResult, type Evidence, judge, keptResult, lastSeen, type Ruling, type ShowsResult, whatFailed } from './proof.ts';

const decisions = [{ id: 'd1', text: 'small letters' }];
const shows = (kind: ShowsResult['kind'], result: ShowsResult['result']): ShowsResult => ({ decision: 'd1', kind, what: 'x', result, note: '', pictures: [] });
const evidence = (...all: ShowsResult[]): Evidence => ({ run: 1, at: 0, version: 'v1', steady: true, checks: [], shows: all });

test.each([
  ['proven', [shows('test', 'passed')]],
  ['check failed', [shows('test', 'passed'), shows('test', 'failed')]],
  ['claim only', []],
  ['claim only', [shows('test', 'missing')]],
  ['claim only', [shows('test', 'passed'), shows('test', 'missing')]],
  ['yours to judge', [shows('page', 'passed')]],
  ['yours to judge', [shows('test', 'passed'), shows('page', 'passed')]],
  ['check failed', [shows('page', 'failed')]],
])('%s from %o', (verdict, all) => {
  expect(judge(decisions, evidence(...all), 'v1')[0]!.verdict).toBe(verdict);
});

test.each<[string, ShowsResult[]]>([
  ['yours to judge', []],
  ['yours to judge', [shows('test', 'missing')]],
  ['yours to judge', [shows('test', 'passed')]],
  ['check failed', [shows('test', 'failed')]],
])('a decision that only you can judge is %s with %o', (verdict, all) => {
  expect(judge([{ ...decisions[0]!, mine: true }], evidence(...all), 'v1')[0]!.verdict).toBe(verdict);
});

test.each<[string, boolean, ShowsResult[], Ruling['verdict'] | null, string]>([
  ['met', false, [], 'met', 'v1'],
  ['met', true, [], 'met', 'v0'],
  ['not met', false, [shows('test', 'passed')], 'not met', 'v1'],
  ['cannot tell', false, [], 'cannot tell', 'v1'],
  ['not judged', false, [shows('test', 'passed')], null, 'v1'],
  ['check failed', false, [shows('test', 'failed')], 'met', 'v1'],
])('a decision that an agent judges is %s, out of date: %s, with %o and %s about %s', (verdict, outOfDate, all, ruled, version) => {
  const judgement = ruled ? { run: 1, at: 0, version, rulings: [{ decision: 'd1', verdict: ruled, says: 'a.ts:1' }] } : undefined;
  expect(judge([{ ...decisions[0]!, judge: true }], evidence(...all), 'v1', judgement)).toMatchObject([{ verdict, outOfDate }]);
});

test('no checks yet means claim only', () => {
  expect(judge(decisions, null, 'v1')).toMatchObject([{ verdict: 'claim only', outOfDate: false }]);
});

test.each([
  ['the code changed after the checks', evidence(shows('test', 'passed')), 'v2'],
  ['the code changed during the checks', { ...evidence(shows('test', 'passed')), steady: false }, 'v1'],
])('out of date when %s', (_name, seen, now) => {
  expect(judge(decisions, seen, now)[0]!.outOfDate).toBe(true);
});

test('a page that breaks sends the work back, a missing test does not', () => {
  expect(whatFailed(evidence(shows('page', 'failed')))).toBe('Failed: page x');
  expect(whatFailed(evidence(shows('test', 'missing')))).toBeNull();
});

test('the last try is the one you answered, and not one that you never saw', () => {
  const tries = [10, 20, 30].map((at) => ({ ...evidence(), run: at, at }));
  expect(lastSeen(tries, [{ kind: 'passed', at: 22 }])).toBeNull();
  expect(lastSeen(tries, [{ kind: 'changes-requested', at: 25 }, { kind: 'passed', at: 40 }])?.run).toBe(20);
});

const browser: CheckResult = { name: 'Browser', command: 'npm run e2e', ok: true, seconds: 90, log: '2-browser.log', end: '', isNew: true };
const approved = (change: Partial<Evidence> = {}): Evidence => ({ ...evidence(), at: 7, envVersion: 'e1', checks: [browser], ...change });
const here = { version: 'v1', envVersion: 'e1' };
const onceCheck = { name: 'Browser tests', run: 'npm run e2e', once: true };

test('a once check keeps its result when the files, the command and the .env files are the same', () => {
  const { isNew: _, ...result } = browser;
  expect(keptResult(onceCheck, approved(), here)).toEqual({ ...result, name: 'Browser tests', kept: { at: 7 } });
});

test.each([
  ['a check without "once"', { ...onceCheck, once: false }, approved(), here],
  ['no evidence of what you said yes to', onceCheck, null, here],
  ['a check that was not in that run', onceCheck, approved({ checks: [] }), here],
  ['a check that failed there', onceCheck, approved({ checks: [{ ...browser, ok: false }] }), here],
  ['a run during which files changed', onceCheck, approved({ steady: false }), here],
  ['another command', { ...onceCheck, run: 'npm run e2e -- --all' }, approved(), here],
  ['other files', onceCheck, approved(), { ...here, version: 'v2' }],
  ['other .env files', onceCheck, approved(), { ...here, envVersion: 'e2' }],
  ['.env files that nobody could read here', onceCheck, approved(), { version: 'v1' }],
  ['a run from before lgtm looked at .env files', onceCheck, (({ envVersion: _, ...old }) => old)(approved()), { version: 'v1' }],
])('with %s the check runs again', (_case, check, seen, version) => {
  expect(keptResult(check, seen, version)).toBeNull();
});

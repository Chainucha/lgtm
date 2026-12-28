import { expect, test } from 'vitest';
import { type CheckResult, type Evidence, judge, keptResult, lastSeen, type ShowsResult, whatFailed } from './proof.ts';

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
const approved = (change: Partial<Evidence> = {}, sameEnvFiles = true) => ({ evidence: { ...evidence(), at: 7, checks: [browser], ...change }, sameEnvFiles });
const onceCheck = { name: 'Browser tests', run: 'npm run e2e', once: true };

test('a once check keeps its result when the files, the command and the .env files are the same', () => {
  const { isNew: _, ...result } = browser;
  expect(keptResult(onceCheck, approved(), 'v1')).toEqual({ ...result, name: 'Browser tests', kept: { at: 7 } });
});

test.each([
  ['a check without "once"', { ...onceCheck, once: false }, approved(), 'v1'],
  ['no evidence of what you said yes to', onceCheck, null, 'v1'],
  ['a check that was not in that run', onceCheck, approved({ checks: [] }), 'v1'],
  ['a check that failed there', onceCheck, approved({ checks: [{ ...browser, ok: false }] }), 'v1'],
  ['a run during which files changed', onceCheck, approved({ steady: false }), 'v1'],
  ['another command', { ...onceCheck, run: 'npm run e2e -- --all' }, approved(), 'v1'],
  ['other files', onceCheck, approved(), 'v2'],
  ['other .env files', onceCheck, approved({}, false), 'v1'],
])('with %s the check runs again', (_case, check, seen, version) => {
  expect(keptResult(check, seen, version)).toBeNull();
});

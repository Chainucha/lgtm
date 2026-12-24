import { expect, test } from 'vitest';
import { type Evidence, judge, readShows, type ShowsResult, whatFailed } from './proof.ts';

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

test('reads what a worker points at', () => {
  expect(readShows(' 1 | Test | list > keeps | order ', decisions)).toEqual({ decision: 'd1', kind: 'test', what: 'list > keeps | order' });
  expect(readShows('2 | test | x', decisions)).toBeNull();
});

test.each(['/rankings?look=a', 'design/a.html', 'http://localhost:3000/en', 'http://task-2.localhost:4600/', 'shots/a.png'])('a design can be at %s', (where) => {
  expect(readShows(`1 | design | A: calm | ${where}`, decisions)).toEqual({ decision: 'd1', kind: 'design', name: 'A: calm', what: where });
});

test.each(['https://example.com/a', 'http://example.com/', 'http://localhost.evil.com/', 'C:/secret.html', 'file:///c:/a.html', '//evil.com', 'notes.txt'])('a design cannot be at %s', (where) => {
  expect(readShows(`1 | design | A | ${where}`, decisions)).toBeNull();
});

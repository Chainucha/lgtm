import { expect, test } from 'vitest';
import type { ShowsResult } from '../core/proof.ts';
import { findBefore, type Seen } from './before.ts';

const page = (more: Partial<ShowsResult> = {}): ShowsResult => ({ decision: 'd1', kind: 'page', what: '/', result: 'passed', note: '', pictures: ['page-1-phone.png'], ...more });
const seen = (task: number, run: number, at: number, ...shows: ShowsResult[]): Seen => ({ task, evidence: { run, at, version: 'v', steady: true, checks: [], shows } });
const now = seen(5, 6, 100, page());
const done = (task: number) => task === 2;

test('the last try of the same task comes before another task', () => {
  const rows = [now, seen(5, 3, 80, page()), seen(2, 3, 90, page())];
  expect(findBefore(page(), now, rows, done)).toEqual({ label: 'Last try', task: 5, run: 3, pictures: ['page-1-phone.png'] });
});

test('without an earlier try it is the newest finished task that showed the page', () => {
  const rows = [seen(3, 3, 95, page()), seen(2, 7, 90, page()), seen(2, 3, 50, page())];
  expect(findBefore(page(), now, rows, done)).toMatchObject({ label: 'Before this task', task: 2, run: 7 });
});

test.each([
  ['another page', page({ what: '/other' }), [seen(2, 3, 90, page())]],
  ['a page that is only newer', page(), [seen(2, 3, 110, page())]],
  ['a page without a picture then', page(), [seen(2, 3, 90, page({ pictures: [] }))]],
  ['a test', page({ kind: 'test', pictures: [] }), [seen(2, 3, 90, page())]],
  ['a design of another task', page({ kind: 'design', name: 'A' }), [seen(2, 3, 90, page({ kind: 'design', name: 'A' }))]],
  ['another version of a design', page({ kind: 'design', name: 'A' }), [seen(5, 3, 90, page({ kind: 'design', name: 'B' }))]],
])('%s has nothing to compare with', (_name, shows, rows) => {
  expect(findBefore(shows, now, rows, done)).toBeNull();
});

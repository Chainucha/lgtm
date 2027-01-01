import { expect, test } from 'vitest';
import { amount } from '../../core/weigh.ts';
import { countedWords, doneWords, firstReviews, fixWords, ofWords, queryOf, readChosen, usualWords } from './words.ts';

const MINUTE = 60_000;

test('a few stand one by one, and from five on there is the usual one and the longest', () => {
  const [few, many] = [{ of: 3, each: [0, 12 * MINUTE, 90 * MINUTE] }, { of: 16, usual: 31 * MINUTE, most: 180 * MINUTE }];
  expect([usualWords(few), ofWords(few)]).toEqual(['under a minute, 12 min, 1 h 30 min', 'each of 3 tasks']);
  expect([usualWords(many), ofWords(many)]).toEqual(['31 min', 'usual of 16, longest 3 h']);
  expect(ofWords({ of: 1, each: [5] })).toBe('the only task');
  expect(ofWords({ of: 9, usual: 1, most: 3_200_000 }, amount, 'most')).toBe('usual of 9, most 3.2 million');
});

test('the address keeps what you chose, and a strange one means everything', () => {
  for (const chosen of [{ project: null, days: null }, { project: 'my shop & more', days: 30 as const }, { project: 'ร้าน', days: null }, { project: null, days: 90 as const }]) expect(readChosen(`#/statistics${queryOf(chosen)}`)).toEqual(chosen);
  expect(queryOf({ project: null, days: null })).toBe('');
  expect(readChosen('#/statistics?days=7&x=1')).toEqual({ project: null, days: null });
});

test('the first reviews say a count and never a rate', () => {
  const review = (tasks: number, first: number) => firstReviews([{ kind: 'review', tries: tasks, cut: 0, judged: { tasks, fixes: 0, first } }]);
  expect([review(17, 11), review(3, 3), review(1, 0), review(0, 0), firstReviews([])]).toEqual(['6 of 17 first reviews found something that had to be fixed.', 'None of 3 first reviews found something that had to be fixed.', '1 of 1 first review found something that had to be fixed.', null, null]);
});

test('what became of the tasks that are done is said for each of them, and merged only for those that are', () => {
  const says = (landed: Partial<Record<'merged' | 'open' | 'nothing' | 'hand', number>>, more = {}) => {
    const done = Object.values(landed).reduce((sum, n) => sum + n, 0);
    return doneWords({ all: done, done, landed: { merged: 0, open: 0, nothing: 0, hand: 0, ...landed }, notPicked: 0, ...more });
  };
  expect(says({ merged: 14 })).toBe('All are merged.');
  expect(says({ merged: 1 })).toBe('It is merged.');
  expect(says({ merged: 12, open: 1, nothing: 1, hand: 1 })).toBe('12 are merged, 1 ended with an open pull request, 1 had nothing left to merge and 1 was yours to merge.');
  expect(says({ open: 2, nothing: 3, hand: 2 })).toBe('2 ended with an open pull request, 3 had nothing left to merge and 2 were yours to merge.');
  expect(says({ merged: 1, hand: 6 })).toBe('1 is merged and 6 were yours to merge.');
  expect(says({ merged: 2 }, { all: 5, notPicked: 1 })).toBe('All are merged. 3 more ended without being done, 1 of them as an attempt that you did not pick.');
  expect(says({}, { all: 2 })).toBe('2 ended without being done.');
});

test('steps that make the work are named, so that nobody misses a number there', () => {
  const made = (kind: 'plan' | 'do') => ({ kind, tries: 2, cut: 0, judged: null });
  const check = { kind: 'check' as const, tries: 2, cut: 0, judged: { tasks: 2, fixes: 0, first: 2 } };
  expect(fixWords([made('plan'), made('do'), check])).toBe('A fix counts at the step that asked for it. Plan and Do make the work and judge nothing, so they have no number for that.');
  expect(fixWords([made('do'), check])).toBe('A fix counts at the step that asked for it. Do makes the work and judges nothing, so it has no number for that.');
  expect(fixWords([check])).toBe('A fix counts at the step that asked for it.');
});

test('a count of tokens says of how many tasks it is, and leaves out those that used none', () => {
  expect(countedWords(2, 3)).toBe('lgtm has a whole count of 2 of the 3 tasks that used tokens, and only those are in here.');
  expect(countedWords(1, 3)).toBe('lgtm has a whole count of 1 of the 3 tasks that used tokens, and only that one is in here.');
  expect([countedWords(3, 3), countedWords(1, 1)]).toEqual(['lgtm has a whole count of all 3 tasks that used tokens.', 'lgtm has a whole count of the only task that used tokens.']);
  expect(countedWords(0, 0)).toBe('None of these tasks used tokens.');
  expect(countedWords(0, 3)).toBe('');
});

import { expect, test } from 'vitest';
import { amount } from '../../core/weigh.ts';
import { firstReviews, ofWords, queryOf, readChosen, usualWords } from './words.ts';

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
  const review = (tasks: number, first: number) => firstReviews([{ kind: 'review', tasks, first }]);
  expect([review(17, 11), review(3, 3), review(1, 0), review(0, 0), firstReviews([])]).toEqual(['6 of 17 first reviews found something that had to be fixed.', 'None of 3 first reviews found something that had to be fixed.', '1 of 1 first review found something that had to be fixed.', null, null]);
});

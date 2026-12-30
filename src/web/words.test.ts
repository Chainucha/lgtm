import { expect, test } from 'vitest';
import { givenLine } from './words.ts';

test('a lesson says how many tasks got it and how many of those needed rework', () => {
  expect(givenLine({ tasks: 6, reworked: 4 })).toBe('Given to 6 tasks, 4 needed rework');
  expect(givenLine({ tasks: 2, reworked: 0 })).toBe('Given to 2 tasks, none needed rework');
  expect(givenLine({ tasks: 1, reworked: 1 })).toBe('Given to 1 task, 1 needed rework');
});

import { expect, test } from 'vitest';
import { readQuestions, readResult, withFiles } from './answer.ts';

test('a question has the options below it, also with the signs that Claude puts around lines', () => {
  expect(readQuestions('**LGTM: asks - Which colour?**\n\n- OPTION: Blue\n- OPTION: Red\n- OPTION: Blue\n\nLGTM: ASKS: Which size?')).toEqual([
    { question: 'Which colour?', options: ['Blue', 'Red'] },
    { question: 'Which size?' },
  ]);
});

test.each(['LGTM: asks -', 'OPTION: Blue', 'I ask myself which colour.', 'LGTM: asks - Which?\nLGTM: failed - no'])('no question for you: %s', (text) => {
  expect(readQuestions(text)).toEqual([]);
});

test('a question after a result counts, and is no result itself', () => {
  expect(readQuestions('LGTM: passed - ok\nLGTM: asks - Which?')).toEqual([{ question: 'Which?' }]);
  expect(readResult('LGTM: asks - Which?')).toBeNull();
});

test('files that come with a change of the database the plan did not name are not taken, because the plan stands as it was', () => {
  const plan = 'LGTM: passed - a plan';
  expect(withFiles(plan, 'FILES: 1 | src/a.ts')).toContain('FILES: 1 | src/a.ts');
  expect(withFiles(plan, 'PART: high, database | Tables\nFILES: 1 | src/a.ts')).toBe(plan);
});

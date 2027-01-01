import { expect, test } from 'vitest';
import { readQuestions, readResult } from './answer.ts';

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

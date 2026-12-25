import { expect, test } from 'vitest';
import { matches, wordsIn } from './match.ts';

test('it splits Thai, and leaves out common words', () => {
  expect(wordsIn('ค้นหาเกมบนมือถือ')).toContain('เกม');
  expect([...wordsIn('The tests with a screenshot-tool')]).toEqual(['test', 'screenshot', 'tool']);
});

test('the closest text comes first, and one shared word is not enough', () => {
  const texts = ['login page is slow', 'slow login on phones', 'the page about invoices', 'nothing alike'];
  expect(matches('Make the login fast, it is slow on phones', texts, (text) => text).map(({ item }) => item)).toEqual(['slow login on phones', 'login page is slow']);
});

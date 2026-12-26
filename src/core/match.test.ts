import { expect, test } from 'vitest';
import { closestNames, matches, wordsIn } from './match.ts';

test('it splits Thai, and leaves out common words', () => {
  expect(wordsIn('ค้นหาเกมบนมือถือ')).toContain('เกม');
  expect([...wordsIn('The tests with a screenshot-tool')]).toEqual(['test', 'screenshot', 'tool']);
});

test('the names that come closest to a wrong one, the best first, and none when nothing is alike', () => {
  const names = ['list > keeps the order', 'list > keeps the filter in the link', 'saves a link', 'draws a chart', 'keeps the filter'];
  expect(closestNames('keep the filter in link', names)).toEqual(['list > keeps the filter in the link', 'keeps the filter', 'saves a link']);
  expect(closestNames('login', names)).toEqual([]);
  expect(closestNames('the', names)).toEqual([]);
});

test('the closest text comes first, and one shared word is not enough', () => {
  const texts = ['login page is slow', 'slow login on phones', 'the page about invoices', 'nothing alike'];
  expect(matches('Make the login fast, it is slow on phones', texts, (text) => text).map(({ item }) => item)).toEqual(['slow login on phones', 'login page is slow']);
});

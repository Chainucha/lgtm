import { expect, test } from 'vitest';
import type { Review } from '../api.ts';
import { againWords, shortLines } from './short.ts';

const short: Review['inShort'] = {
  done: { text: 'The filter stays in the link', by: 'Your terminal' }, checked: { text: 'All checks passed, with 48 tests', went: 'well' },
  notDone: { text: 'Thai text; No proof for decision 2', said: [{ text: 'Thai text' }], unproven: ['d2'] }, needed: { text: 'Keep the old list?', kind: 'answer' }, again: false,
};
const words = (one: Review['inShort']) => shortLines(one).map(({ label, from, text }) => [label, from, text].filter(Boolean).join(' '));

test('A task is told in four lines: done, checked, not done, and the decision it needs from you', () => {
  expect(words(short)).toEqual([
    'Done Your terminal says: "The filter stays in the link."', 'Checked Checked by lgtm: All checks passed, with 48 tests.',
    'Not done Thai text; No proof for decision 2.', 'Decision needed Keep the old list?',
  ]);
  expect(shortLines(short).map(({ waits }) => waits)).toEqual([false, false, false, true]);
});

test('Before any work the four lines are still there, and claim nothing', () => {
  const nothing = { done: { text: 'Nothing handed over yet', by: null }, checked: { text: 'Nothing checked yet', went: null }, notDone: { text: 'Nothing handed over yet', said: null, unproven: [] }, needed: { text: 'Nothing now', kind: null }, again: false };
  expect(words(nothing)).toEqual(['Done Nothing handed over yet.', 'Checked Nothing checked yet.', 'Not done Nothing handed over yet.', 'Decision needed Nothing now.']);
});

test('When a task went back to the worker, the summary says that three of its lines are about the try before', () => {
  expect(againWords({ ...short, again: true })).toBe('The task went back to the worker. Done, Checked and Not done are about the try before this one.');
  expect(againWords(short)).toBe('');
});

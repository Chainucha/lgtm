import { expect, test } from 'vitest';
import { readFixFirst } from './fix-first.ts';

test.each([
  'FIX FIRST: a.ts:1 loses data',
  '**FIX FIRST:** a.ts:1 loses data',
  '**FIX FIRST**: a.ts:1 loses data',
  '**FIX FIRST: a.ts:1 loses data**',
  '- FIX FIRST: a.ts:1 loses data',
  '• FIX FIRST: a.ts:1 loses data',
  '- [ ] FIX FIRST: a.ts:1 loses data',
  '1. **FIX FIRST**: a.ts:1 loses data',
  '> fix first: a.ts:1 loses data',
  'FIX FIRST - a.ts:1 loses data',
  '## FIX FIRST\n\na.ts:1 loses data\n\nThe rest is fine.',
  '## FIX FIRST\n\n- a.ts:1 loses data\n\nSmaller things:\n- a name',
  'FIX FIRST:\r\n1. a.ts:1 loses data\r\n   when the list is empty\r\n\r\nThe rest is fine.',
  '```\nFIX FIRST: a.ts:1 loses data\n```',
])('an agent may write the line as it likes: %j', (text) => {
  expect(readFixFirst(`LGTM: passed - ok\n${text}`)).toEqual({ list: ['a.ts:1 loses data'], unread: false });
});

test('each line is one thing, and each point of a list too', () => {
  expect(readFixFirst('FIX FIRST: one\nFIX FIRST: two\n\nFIX FIRST:\n- _three.ts:1\n\n- **four**').list).toEqual(['one', 'two', '_three.ts:1', 'four']);
});

test.each(['FIX FIRST: nothing', 'FIX FIRST: None.', '- FIX FIRST: (none)', 'FIX FIRST: n/a', 'FIX FIRST: Nothing to fix before the merge.', 'FIX FIRST: none found', '## FIX FIRST\nNothing.', 'All good. I would fix nothing first.'])('nothing is nothing: %j', (text) => {
  expect(readFixFirst(text)).toEqual({ list: [], unread: false });
});

test.each(['Please FIX FIRST the empty list.', 'Two things to FIX FIRST: a.ts and b.ts', 'FIX FIRST:', 'FIX FIRST:\n\n'])('words that lgtm can not read are never taken for nothing: %j', (text) => {
  expect(readFixFirst(text)).toEqual({ list: [], unread: true });
});

test('a real fault that begins with "No" or "None" is not taken for nothing', () => {
  expect(readFixFirst('FIX FIRST: No null check in a.ts:1\nFIX FIRST: None of the rows is saved').list).toHaveLength(2);
});

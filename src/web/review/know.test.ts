import { expect, test } from 'vitest';
import { thingsToKnow } from './know.ts';

test('what would stop the merge comes before what is only good to know', () => {
  const all = thingsToKnow({ mergeTrouble: { into: 'main', clash: ['src/list.ts'], unsaved: ['page.txt'], folder: 'C:/shop' }, leftOut: ['a.ts', 'b.ts'], tests: { gone: ['keeps the genre'], skipped: [], added: 0 } });
  expect(all.map(({ text }) => text)).toEqual([
    'This would not merge. main changed the same lines in src/list.ts. Ask Claude to bring this up to date with main first.',
    'Unsaved work in C:/shop is in the way: page.txt. Save it or undo it there first.',
    '2 files are not in a commit, so they would not be merged. Ask for a commit first, unless that is right.',
    '1 test is gone or renamed since this task began.',
  ]);
  expect(all.at(-1)!.names).toEqual(['keeps the genre']);
});

test('a long list of files gets short in the sentence, and stays whole below it', () => {
  const [one] = thingsToKnow({ mergeTrouble: { into: 'main', clash: [], unsaved: ['1', '2', '3', '4', '5', '6', '7'], folder: 'C:/shop' }, leftOut: [], tests: null });
  expect(one).toMatchObject({ text: 'Unsaved work in C:/shop is in the way: 1, 2, 3, 4, 5 and 2 more. Save it or undo it there first.', names: { length: 7 } });
});

test('without trouble there is nothing to know', () => {
  expect(thingsToKnow({ mergeTrouble: null, leftOut: [], tests: null })).toEqual([]);
});

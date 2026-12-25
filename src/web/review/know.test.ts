import { expect, test } from 'vitest';
import { thingsToKnow, troubleIn } from './know.ts';

const nothing = { mergeTrouble: null, leftOut: [], tests: null };
const trouble = (clash: string[], unsaved: string[]) => ({ ...nothing, mergeTrouble: { into: 'main', clash, unsaved, folder: 'C:/shop' } });

test('what would stop the merge comes before what is only good to know', () => {
  const all = thingsToKnow({ ...trouble(['src/list.ts'], ['page.txt']), leftOut: ['a.ts', 'b.ts'], tests: { gone: ['keeps the genre'], skipped: ['one', 'two'], added: 0 } });
  expect(all.map(({ text, names }) => [text, ...names])).toEqual([
    ['This would not merge. main changed the same lines in src/list.ts.'],
    ['Unsaved work on your computer is in the way of the merge. Save it or undo it there first: page.txt.'],
    ['2 files are not in a commit, so they would not be merged:', 'a.ts', 'b.ts'],
    ['1 test is gone or renamed: keeps the genre.'],
    ['2 tests are skipped now:', 'one', 'two'],
  ]);
});

test('what the worker can solve can be asked with its files, and what only you can solve can not', () => {
  const [clash, unsaved] = thingsToKnow(trouble(['a.ts', 'b.ts'], ['page.txt']));
  expect(clash!.ask!.comment).toBe('Bring this up to date with main. These files clash: a.ts, b.ts.');
  expect(unsaved!.ask).toBeNull();
});

test('only what stops the merge takes the green button', () => {
  expect(troubleIn(thingsToKnow({ ...trouble([], ['page.txt']), leftOut: ['a.ts'] }))?.key).toBe('unsaved');
  expect(troubleIn(thingsToKnow({ ...nothing, leftOut: ['a.ts'], tests: { gone: ['x'], skipped: [], added: 0 } }))).toBeUndefined();
});

test('without trouble there is nothing to know', () => {
  expect(thingsToKnow(nothing)).toEqual([]);
});

import { expect, test } from 'vitest';
import { thingsToKnow, troubleIn } from './know.ts';

const nothing = { mergeTrouble: null, goesAlong: [], leftOut: [], tests: null };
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

test('commits that go to origin with the work are named, and they do not stop your yes', () => {
  const all = thingsToKnow({ ...nothing, goesAlong: ['a1b2c3 Fix the menu', 'd4e5f6 New colours'] });
  expect(all).toMatchObject([{ key: 'along', short: '2 other commits go to origin too', names: ['a1b2c3 Fix the menu', 'd4e5f6 New colours'], ask: null }]);
  expect(troubleIn(all)).toBeUndefined();
  expect(thingsToKnow({ ...nothing, goesAlong: ['a1b2c3 Fix the menu'] })[0]!.text).toBe('1 commit of your main branch is not at origin yet, and it goes there with this work: a1b2c3 Fix the menu.');
});

test('files that the agents of a swarm changed beside the plan are good to know, and stop nothing', () => {
  const swarm = { step: 'do', most: 5, offers: 5, locked: 'over', agents: [], kept: [], outside: [{ file: 'package.json', agent: 2 }] };
  const [one] = thingsToKnow({ ...nothing, swarm });
  expect([one!.short, one!.text, one!.ask]).toEqual(['1 file was not in the plan of an agent', 'An agent changed a file that the plan did not name for it: package.json, by agent 2.', null]);
  expect(troubleIn([one!])).toBeUndefined();
});

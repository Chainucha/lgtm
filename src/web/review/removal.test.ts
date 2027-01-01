import { expect, test } from 'vitest';
import { afterWords, goesOf, ownOf, staysOf } from './removal.ts';

const removal = { title: 'Filter', lines: 4, comments: 0, pictures: 0, files: 0, copy: null, after: [], bytes: 0, lessons: 0, branch: null };

test('the question names what goes and what stays, and nothing that is not there', () => {
  expect(goesOf(removal)).toEqual(['The history with 4 lines, and the tokens it used']);
  expect(staysOf(7, removal)).toEqual(['Your project and all that is in Git', 'The number 7, which no other task gets']);
  const all = { ...removal, comments: 1, pictures: 2, files: 3, copy: { folder: 'C:/shop.worktrees/task-7', own: [] }, lessons: 1, branch: 'lgtm/task-7' };
  expect(goesOf(all).slice(1)).toEqual(['2 pictures', '3 other files with what the checks said', '1 comment', 'Its copy of the project in C:/shop.worktrees/task-7, which has no unsaved work']);
  expect([ownOf(removal), ownOf(all)]).toEqual([[], []]);
  const many = { ...all, copy: { ...all.copy, own: [{ name: 'rows/', bytes: 2048, files: 25, largest: ['shop.sqlite', 'of/1.bin'] }, { name: 'rows/tool/.git/', bytes: 1024, files: 9 }] } };
  expect(ownOf(many)).toEqual(['rows/ with 25 files, such as shop.sqlite and of/1.bin, 2 KB', 'rows/tool/.git/, a Git repository of its own, 1 KB']);
  const withOwn = { ...all, copy: { ...all.copy, own: [{ name: 'data/shop.sqlite', bytes: 2048 }, { name: 'notes.txt', bytes: 0 }] } };
  expect(goesOf(withOwn).at(-1)).toBe('Its copy of the project in C:/shop.worktrees/task-7');
  expect(ownOf(withOwn)).toEqual(['data/shop.sqlite, 2 KB', 'notes.txt, empty']);
  expect(staysOf(7, all).slice(0, 2)).toEqual(['The branch lgtm/task-7 with all commits', '1 lesson from it']);
  expect([afterWords([8]), afterWords([8, 9, 12])]).toEqual(['Task 8 comes after this one, and no longer waits for it.', 'Tasks 8, 9 and 12 come after this one, and no longer wait for it.']);
});

test('the copies of the other agents of a swarm go too, and their branches with work stay', () => {
  const all = { ...removal, others: [{ folder: 'C:/shop.worktrees/task-7-2', own: [{ name: 'notes.txt', bytes: 0 }] }], branch: 'lgtm/task-7', otherBranches: ['lgtm/task-7-2'] };
  expect(goesOf(all).at(-1)).toBe('The copy of another agent in C:/shop.worktrees/task-7-2');
  expect(ownOf(all)).toEqual(['notes.txt, empty, in C:/shop.worktrees/task-7-2']);
  expect(staysOf(7, all).slice(0, 2)).toEqual(['The branch lgtm/task-7 with all commits', 'The branch lgtm/task-7-2 of another agent']);
});

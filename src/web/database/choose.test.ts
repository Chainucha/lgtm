import { expect, test } from 'vitest';
import type { OldLesson, PruneList } from '../../server/database.ts';
import { chosenOf, lessonKey, pictureKey, tickedAtFirst, tickedInNew, whatGoes } from './choose.ts';

const lesson = (id: number, unused: boolean): OldLesson => ({ id, project: 'shop', kind: 'keep', text: 'x', state: unused ? 'in use' : 'rejected', at: 1, unused, given: null });
const list: PruneList = {
  pictures: [[3, 2], [5, 1]].map(([task, pictures]) => ({ task: task!, title: 'Filter', project: 'shop', endedAt: 1, pictures: pictures!, bytes: 9 })),
  lessons: [lesson(1, false), lesson(2, true)],
};

test('a lesson in use is not ticked by itself, and the button names exactly what is ticked', () => {
  const first = tickedAtFirst(list);
  const chosen = chosenOf(list, first);
  expect(chosen).toEqual({ pictures: [{ task: 3, pictures: 2 }, { task: 5, pictures: 1 }], lessons: [{ id: 1, state: 'rejected' }] });
  expect(whatGoes(chosen)).toBe('3 pictures and 1 lesson');
  expect(whatGoes(chosenOf(list, new Set([pictureKey(5)])))).toBe('1 picture');
  expect(whatGoes(chosenOf(list, new Set([...first, lessonKey(2)].filter((key) => key.startsWith('lesson')))))).toBe('2 lessons');
  expect(whatGoes(chosenOf(list, new Set()))).toBeNull();
});

test('what you unticked stays unticked when a new list comes', () => {
  const next: PruneList = { pictures: [...list.pictures, { ...list.pictures[0]!, task: 8 }], lessons: [lesson(1, false), lesson(2, true), lesson(4, false)] };
  const ticked = tickedInNew(next, list, new Set([pictureKey(5), lessonKey(2)]));
  expect(chosenOf(next, ticked)).toEqual({ pictures: [{ task: 5, pictures: 1 }, { task: 8, pictures: 2 }], lessons: [{ id: 2, state: 'in use' }, { id: 4, state: 'rejected' }] });
});

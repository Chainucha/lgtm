import type { Chosen, PruneList } from '../../server/database.ts';
import { count } from '../words.ts';

export const pictureKey = (task: number) => `task ${task}`;
export const lessonKey = (id: number) => `lesson ${id}`;

/** What is ticked at first. A lesson in use is only proposed, so you tick it yourself. */
export const tickedAtFirst = ({ pictures, lessons }: PruneList): ReadonlySet<string> =>
  new Set([...pictures.map(({ task }) => pictureKey(task)), ...lessons.flatMap(({ id, unused }) => (unused ? [] : [lessonKey(id)]))]);

/** What you ticked or unticked stays so in a new list. */
export function tickedInNew(next: PruneList, last: PruneList, ticked: ReadonlySet<string>): ReadonlySet<string> {
  const known = new Set([...last.pictures.map(({ task }) => pictureKey(task)), ...last.lessons.map(({ id }) => lessonKey(id))]);
  const fresh = [...tickedAtFirst(next)].filter((key) => !known.has(key));
  return new Set([...ticked, ...fresh]);
}

/** What goes to the server, with what you saw of each. */
export const chosenOf = ({ pictures, lessons }: PruneList, ticked: ReadonlySet<string>): Chosen => ({
  pictures: pictures.filter(({ task }) => ticked.has(pictureKey(task))).map(({ task, pictures: n }) => ({ task, pictures: n })),
  lessons: lessons.filter(({ id }) => ticked.has(lessonKey(id))).map(({ id, state }) => ({ id, state })),
});

/** "212 pictures and 3 lessons", or null when nothing is ticked. */
export function whatGoes({ pictures, lessons }: Chosen): string | null {
  const files = pictures.reduce((sum, one) => sum + one.pictures, 0);
  return [files && count(files, 'picture'), lessons.length && count(lessons.length, 'lesson')].filter(Boolean).join(' and ') || null;
}

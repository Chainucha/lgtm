import { expect, test } from 'vitest';
import type { TaskLine } from '../api.ts';
import { movedBy, queuesOf, sortedBy } from './queue.ts';

const task = (id: number, project: string, place?: number): TaskLine => ({
  id, title: `t${id}`, project, team: 'Build', now: '', alert: 'grey', open: true, changedAt: id, state: place ? 'queued' : 'ready', steps: [], heardAt: null, asks: false, untold: false, proven: null, decisions: 0, after: [], picture: null, wide: null,
  ...(place && { queue: { place, since: 0, open: 3, limit: 3 } }),
});

test('each project with a queue is one list, in the order of the queue', () => {
  const queues = queuesOf([task(9, 'shop', 1), task(8, 'shop', 3), task(7, 'blog', 1), task(6, 'shop', 2), task(5, 'shop'), task(4, 'games')]);
  expect(queues.map(({ project, open, limit, tasks }) => [project, open, limit, tasks.map(({ id }) => id)])).toEqual([['blog', 3, 3, [7]], ['shop', 3, 3, [9, 6, 8]]]);
});

test('your order stays while lgtm saves it, also when tasks come and go', () => {
  const [{ tasks }] = queuesOf([task(1, 'shop', 1), task(3, 'shop', 2), task(4, 'shop', 3)]) as [ReturnType<typeof queuesOf>[number]];
  expect(sortedBy(tasks, [3, 2, 1]).map(({ id }) => id)).toEqual([3, 1, 4]);
});

test('a task moves one place, and not past the ends', () => {
  expect(movedBy([1, 2, 3], 3, -1)).toEqual([1, 3, 2]);
  expect(movedBy([1, 2, 3], 1, 1)).toEqual([2, 1, 3]);
  expect(movedBy([1, 2, 3], 1, -1)).toBeNull();
  expect(movedBy([1, 2, 3], 3, 1)).toBeNull();
});

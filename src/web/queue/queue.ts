import type { TaskLine } from '../api.ts';

export type Queued = TaskLine & { queue: NonNullable<TaskLine['queue']> };
/** `open` and `limit` say how full the project is. */
export type ProjectQueue = Pick<Queued['queue'], 'open' | 'limit'> & { project: string; tasks: Queued[] };

/** One for each project with a queue, the task that goes first at the top. */
export function queuesOf(tasks: TaskLine[]): ProjectQueue[] {
  const queued = tasks.filter((task): task is Queued => task.queue !== undefined);
  return [...Map.groupBy(queued, ({ project }) => project)]
    .map(([project, own]) => ({ project, open: own[0]!.queue.open, limit: own[0]!.queue.limit, tasks: own.sort((a, b) => a.queue.place - b.queue.place) }))
    .sort((a, b) => a.project.localeCompare(b.project));
}

/** The tasks in the order you just gave them, the way the server saves it: a task that came meanwhile stays behind the others. */
export function sortedBy(tasks: Queued[], ids: number[]): Queued[] {
  const at = ({ id }: Queued) => (ids.includes(id) ? ids.indexOf(id) : ids.length);
  return tasks.toSorted((a, b) => at(a) - at(b));
}

/** The numbers with one of them moved up or down. Null at the end of the queue. */
export function movedBy(ids: number[], id: number, by: 1 | -1): number[] | null {
  const from = ids.indexOf(id);
  const to = from + by;
  return ids[to] === undefined ? null : ids.with(from, ids[to]).with(to, id);
}

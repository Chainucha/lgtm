import { reasonsOf } from '../../core/task.ts';
import type { TaskLine } from '../api.ts';
import type { Tree } from '../shell/blocks.ts';

/** `ready`: the result is there. `open`: not yet. `never`: the earlier task was abandoned. */
export type Kind = 'ready' | 'open' | 'never';
export type Link = { from: number; to: number; kind: Kind };
export type Graph = { tasks: TaskLine[]; byId: Map<number, TaskLine>; links: Link[] };

/** The same rule as in the scheduler: a task may start when the ones before it are done. */
const kindOf = ({ state }: TaskLine): Kind => (state === 'done' ? 'ready' : state === 'abandoned' ? 'never' : 'open');

/** Everything you reach from one, in one direction. */
export function reach(links: Pick<Link, 'from' | 'to'>[], start: number, way: 'before' | 'after'): Set<number> {
  const found = new Set<number>();
  const visit = (id: number) => {
    for (const { from, to } of links) {
      const next = way === 'after' ? (from === id ? to : null) : to === id ? from : null;
      if (next === null || found.has(next)) continue;
      found.add(next);
      visit(next);
    }
  };
  visit(start);
  return found;
}

/** The tasks that wait for another, and what they wait for. A task without a link says nothing about order. Chains get shorter while work gets done. */
export function graphOf(all: TaskLine[]): Graph {
  const wanted = new Set(all.filter(({ open }) => open).flatMap(({ after }) => after));
  const inPlay = all.filter(({ id, open }) => open || wanted.has(id)).sort((a, b) => a.id - b.id);
  const known = new Map(inPlay.map((task) => [task.id, task]));
  const links: Link[] = [];
  for (const { id, after } of inPlay) {
    for (const from of after) {
      const before = known.get(from);
      // A circle can't be made in lgtm. If one is there anyway, the page must not hang on it.
      if (before && from !== id && !reach(links, id, 'after').has(from)) links.push({ from, to: id, kind: kindOf(before) });
    }
  }
  const linked = new Set(links.flatMap(({ from, to }) => [from, to]));
  const tasks = inPlay.filter(({ id }) => linked.has(id));
  return { tasks, byId: new Map(tasks.map((task) => [task.id, task])), links };
}

/** `also`: the other tasks it waits for, because a block has only one arrow into it. */
export type InOrder = { task: TaskLine; also: number[] };

/** Each task once, below the last one it waits for. */
export function treesOf({ tasks, links, byId }: Graph): Tree<InOrder>[] {
  const beforeOf = (id: number) => links.filter(({ to }) => to === id).map(({ from }) => from);
  const depth = (id: number): number => Math.max(-1, ...beforeOf(id).map(depth)) + 1;
  const parents = new Map(tasks.map(({ id }) => [id, beforeOf(id).sort((a, b) => depth(b) - depth(a) || a - b)[0] ?? null]));
  const tree = (id: number): Tree<InOrder> => ({
    key: `${id}`,
    item: { task: byId.get(id)!, also: beforeOf(id).filter((from) => from !== parents.get(id)) },
    children: tasks.filter((task) => parents.get(task.id) === id).map((task) => tree(task.id)),
  });
  return tasks.filter(({ id }) => parents.get(id) === null).map(({ id }) => tree(id));
}

/** The open tasks that can't go on before this one is done. */
export const heldBy = ({ links, byId }: Graph, id: number) => [...reach(links, id, 'after')].filter((one) => byId.get(one)!.open);

/** What needs you, with the task that frees the most work first. */
export function firstUp(graph: Graph): { task: TaskLine; held: number }[] {
  return graph.tasks
    .filter(({ alert }) => alert !== 'grey')
    .map((task) => ({ task, held: heldBy(graph, task.id).length }))
    .sort((a, b) => b.held - a.held || Number(b.task.alert === 'red') - Number(a.task.alert === 'red') || a.task.changedAt - b.task.changedAt);
}

/** `why` holds the reasons of the links that still hold it up. `about` says the same where `text` does not stand beside it. */
export type Waiting = { text: string; short: string; never: boolean; why?: string; about?: string };

/** Why a task does not go on, in words. Null when no other task holds it up. */
export function waitingOf(task: TaskLine, byId: ReadonlyMap<number, TaskLine>): Waiting | null {
  if (task.state !== 'queued' && task.state !== 'ready' && task.state !== 'paused') return null;
  const before = task.after.flatMap((id) => byId.get(id) ?? []).filter((one) => kindOf(one) !== 'ready');
  const never = before.find((one) => kindOf(one) === 'never');
  if (never) return { text: `Task ${never.id} was abandoned`, short: 'Never starts', never: true };
  const [first] = before;
  if (!first) return null;
  const several = before.length > 1;
  const text = several ? `Waiting for ${before.length} tasks` : `Waiting for task ${first.id}`;
  const why = reasonsOf(before.flatMap(({ id }) => (task.afterWhy?.[id] ? [{ task: id, why: task.afterWhy[id] }] : [])), several);
  const reason = why && { why, about: `${text}${several ? '. ' : ': '}${why}` };
  if (several) return { text, short: `After ${before.length} tasks`, never: false, ...reason };
  if (first.alert === 'red') return { text: `Waiting, task ${first.id} stopped`, short: `Task ${first.id} stopped`, never: false, ...reason };
  return { text, short: `After task ${first.id}`, never: false, ...reason };
}

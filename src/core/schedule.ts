import { isAgent } from './loop.ts';
import { isOpen, stepOf, type Task } from './task.ts';

export type Limits = { agentsAtOnce: number; openTasksPerProject: number };

const agentAtWork = (task: Task) => task.state.kind === 'running' && isAgent(stepOf(task));

/** Why the task's next step can't start now, or null when it can. */
export function waitsFor(task: Task, all: Task[], limits: Limits, at: number): string | null {
  if (!task.placeReady) return 'its copy of the folder';
  if (task.state.kind === 'paused' && task.state.until > at) {
    return `the usage limit, until ${new Date(task.state.until).toISOString()}`;
  }

  const since = task.databaseSince;
  if (since !== undefined) {
    const first = all.find(
      (other) =>
        other.id !== task.id &&
        other.project === task.project &&
        isOpen(other) &&
        other.databaseSince !== undefined &&
        (other.databaseSince < since || (other.databaseSince === since && other.id < task.id)),
    );
    if (first) return `task ${first.id}, which also changes the database`;
  }

  if (isAgent(stepOf(task)) && all.filter(agentAtWork).length >= limits.agentsAtOnce) {
    return `one of the ${limits.agentsAtOnce} agents at work to finish`;
  }
  return null;
}

/** Why a new task can't be opened in the project, or null when it can. */
export function projectIsFull(project: string, all: Task[], limits: Limits): string | null {
  const open = all.filter((task) => task.project === project && isOpen(task));
  return open.length >= limits.openTasksPerProject
    ? `${project} already has ${open.length} open tasks: ${open.map((task) => task.id).join(', ')}`
    : null;
}

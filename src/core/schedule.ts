import { isAgent, LGTM } from './loop.ts';
import { isOpen, namesOf, stepOf, type Task } from './task.ts';

export type Limits = {
  agentsAtOnce: number;
  openTasksPerProject: (project: string) => number;
  /** Agents that work for no single task, such as the adviser when it reads ended ones. */
  otherAgents?: () => number;
};

const agentAtWork = (task: Task) => task.state.kind === 'running' && isAgent(stepOf(task));

const adviserAtWork = ({ advice }: Task) => advice?.kind === 'asked' && !!advice.agent;
export const agentsAtWork = (all: Task[], { otherAgents }: Limits) =>
  all.filter(agentAtWork).length + all.filter(adviserAtWork).length + (otherAgents?.() ?? 0);

export const isWaiting = ({ state }: Task) => state.kind === 'ready' || state.kind === 'paused';

/** The tasks this one comes after that were abandoned, while they keep it from starting. */
export const neverReady = (task: Task, all: Task[]) =>
  isWaiting(task) ? task.after.filter((id) => all.some((other) => other.id === id && other.state.kind === 'abandoned')) : [];

/**
 * The tasks this one still waits for, or null when all of them are ready.
 * Ready means done: every step passed and you approved the result. Its branch may not be merged yet.
 * An abandoned task never gets ready, so you decide how the task after it goes on.
 */
export function waitsForTasks(task: Task, all: Task[]): string | null {
  const never = neverReady(task, all);
  if (never.length) {
    const [were, them] = never.length === 1 ? ['was', 'it'] : ['were', 'them'];
    return `${namesOf(never)}, which ${were} abandoned. Run lgtm unlink ${task.id} ${never.map((id) => `--after ${id}`).join(' ')} to go on without ${them}, or abandon this one too`;
  }
  const waiting = task.after.filter((id) => all.find((other) => other.id === id)?.state.kind !== 'done');
  return waiting.length ? namesOf(waiting) : null;
}

/** Why the task's next step can't start now, or null when it can. `all` holds the open tasks and the ones they come after. */
export function waitsFor(task: Task, all: Task[], limits: Limits, at: number): string | null {
  const tasks = waitsForTasks(task, all);
  if (tasks) return tasks;
  if (!task.placeReady) return 'its copy of the folder';
  if (task.state.kind === 'paused' && task.state.until > at) {
    if (task.state.why !== undefined) return `a second try in half a minute. ${task.state.why}`;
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
        // A task that waits for others lets the next one go first. Otherwise the two could wait for each other.
        !(isWaiting(other) && waitsForTasks(other, all)) &&
        (other.databaseSince < since || (other.databaseSince === since && other.id < task.id)),
    );
    if (first) return `task ${first.id}, which also changes the database`;
  }

  if (stepOf(task).who === LGTM) {
    const other = all.find((one) => one.id !== task.id && one.state.kind === 'running' && stepOf(one).who === LGTM);
    if (other) return `the ${stepOf(other).does === 'merge' ? 'merge' : 'checks'} of task ${other.id}`;
  }

  if (isAgent(stepOf(task)) && agentsAtWork(all, limits) >= limits.agentsAtOnce) {
    return `one of the ${limits.agentsAtOnce} agents at work to finish`;
  }
  return null;
}

/** Why a new task can't be opened in the project, or null when it can. */
export function projectIsFull(project: string, all: Task[], limits: Limits): string | null {
  // Work at origin can wait there for days, and nobody works on it here.
  const open = all.filter((task) => task.project === project && isOpen(task) && task.state.kind !== 'away');
  return open.length >= limits.openTasksPerProject(project)
    ? `${project} already has ${open.length} open tasks: ${open.map((task) => task.id).join(', ')}`
    : null;
}

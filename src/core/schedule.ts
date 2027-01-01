import { entryOf, oneEach } from './contest.ts';
import { HELP } from './help.ts';
import { isAgent, LGTM } from './loop.ts';
import { agentOf, teamAtWork, waitsForMates } from './swarm.ts';
import { asksOf, errandsOf, helpersAtWork, isOpen, lanesOf, namesOf, rungOf, stepOf, type Task, waitsForAnswer } from './task.ts';

export type Limits = {
  agentsAtOnce: number;
  openTasksPerProject: (project: string) => number;
  /** Agents that work for no single task, such as the adviser when it reads ended ones. */
  otherAgents?: () => number;
};

const agentAtWork = (task: Task) => task.state.kind === 'running' && isAgent(stepOf(task)) && !asksOf(task);
/** Its agent has all your answers coming, so it keeps the next place for an agent. */
const goesOn = (task: Task) => !!asksOf(task) && !waitsForAnswer(task);
const goingOn = (task: Task) => lanesOf(task).filter(goesOn).length;

/** Only a loop goes on by itself after advice. The agents that help it get the next places, because other tasks could take every one before them. */
const nextHelpers = ({ state, advice }: Task): number => (state.kind === 'ready' ? errandsOf(advice).filter(({ errand }) => !errand.agent).length : 0);
const countOf = (all: Task[], of: (task: Task) => number) => all.reduce((sum, task) => sum + of(task), 0);
const helping = (task: Task) => helpersAtWork(task).length;
/** The agents of one step that work now. In a swarm these are several. */
const atWorkIn = (task: Task) => lanesOf(task).filter(agentAtWork).length;
export const agentsAtWork = (all: Task[], { otherAgents }: Limits) =>
  countOf(all, atWorkIn) + countOf(all, helping) + (otherAgents?.() ?? 0);

/** What the next round of a loop waits for, or null. Help that takes too long is not waited for. */
function waitsForHelp(task: Task, all: Task[], limits: Limits, at: number): string | null {
  const { state, advice } = task;
  if (state.kind !== 'ready' || advice?.kind !== 'asked') return null;
  const { waits, lateMs } = HELP[rungOf(advice)];
  const place = nextHelpers(task) && !helping(task) ? isFull(agentsAtWork(all, limits), limits) : null;
  if (place) return `${waits}, which waits for ${place}`;
  return nextHelpers(task) || errandsOf(advice).some(({ errand }) => at - errand.at <= lateMs) ? waits : null;
}

const isFull = (atWork: number, { agentsAtOnce }: Limits): string | null => (atWork >= agentsAtOnce ? `one of the ${agentsAtOnce} agents at work to finish` : null);
/** Why an agent can't get your answers yet, or null when it can. `telling` is how many others get theirs at this moment. */
export const waitsToGoOn = (all: Task[], limits: Limits, telling = 0): string | null => isFull(agentsAtWork(all, limits) + telling, limits);

/** For a task whose agent asked you something and has your answers coming. */
export function goesOnWords(task: Task, all: Task[], limits: Limits): string {
  const { who, name } = stepOf(task);
  const wait = waitsForAnswer(task) ? 'your answer' : waitsToGoOn(all, limits);
  return wait ? `${name} waits for ${wait}` : `${teamAtWork(task) ? `Agent ${agentOf(task)}` : who} gets your answer now`;
}

export const isWaiting = ({ state }: Task) => state.kind === 'queued' || state.kind === 'ready' || state.kind === 'paused';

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
  if (task.state.kind === 'queued') return `room in ${task.project}`;
  if (!task.placeReady) return 'its copy of the folder';
  if (task.state.kind === 'paused' && task.state.until > at) {
    if (task.state.why !== undefined) return `a second try in half a minute. ${task.state.why}`;
    return `the usage limit, until ${new Date(task.state.until).toISOString()}`;
  }

  const help = waitsForHelp(task, all, limits, at);
  if (help) return help;
  const mates = task.mate === undefined ? waitsForMates(task) : null;
  if (mates) return mates;

  const since = task.databaseSince;
  if (since !== undefined) {
    const first = all.find(
      (other) =>
        other.id !== task.id &&
        other.project === task.project &&
        isOpen(other) &&
        other.state.kind !== 'queued' &&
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

  // The agents that help it end when the step begins.
  return isAgent(stepOf(task)) ? isFull(agentsAtWork(all, limits) + countOf(all, goingOn) + countOf(all, nextHelpers) - helping(task), limits) : null;
}

/** An agent could start on this task at once if there was a place for it. */
const wantsPlace = (task: Task, all: Task[], limits: Limits, at: number) =>
  isWaiting(task) && isAgent(stepOf(task)) && waitsFor(task, all, { ...limits, agentsAtOnce: Infinity }, at) === null;

const SETTING = '"Agents at once" in Settings';
/**
 * Why one of the other agents of a swarm can't start now, or null when it can. `lane` is the view of the task for that agent.
 * A place goes to the next step of any task first, so a swarm never keeps the others waiting. A swarm without any agent at work has the same right as they have, so it never waits for ever either.
 */
export function mateWaits(lane: Task, all: Task[], limits: Limits, at: number): string | null {
  const { state } = lane;
  if (state.kind === 'paused' && state.until > at) return state.why === undefined ? `the usage limit, until ${new Date(state.until).toISOString()}` : `a second try in half a minute. ${state.why}`;
  const task = all.find(({ id }) => id === lane.id);
  if (!task || task.state.kind === 'needs-you') return 'you, because the task stopped';
  const team = teamAtWork(task);
  if (team && !team.job && !team.did.length) return 'agent 1, which begins first';
  const full = isFull(agentsAtWork(all, limits) + countOf(all, goingOn) + countOf(all, nextHelpers), limits);
  if (full) return `${full}. ${SETTING} says how many may work`;
  const first = atWorkIn(task) ? all.find((other) => wantsPlace(other, all, limits, at)) : undefined;
  return first ? `${first.id === task.id ? 'agent 1' : `task ${first.id}`}, which gets the next free place. ${SETTING} says how many may work` : null;
}

/** The first of these tasks that can't go on before the queue does. It is in the queue, or it waits for one that is. */
export const heldByQueue = (ids: number[], all: Task[]): number | undefined =>
  ids.find((id) => {
    const task = all.find((one) => one.id === id);
    return !!task && (task.state.kind === 'queued' || waitsForQueue(task, all));
  });

const waitsForQueue = (task: Task, all: Task[]): boolean => isWaiting(task) && heldByQueue(task.after, all) !== undefined;

/** The tasks that take up room in the project, with one attempt for each contest. */
export const takingRoom = (project: string, all: Task[]): Task[] =>
  oneEach(all.filter((task) =>
    task.project === project && isOpen(task) && task.state.kind !== 'queued' &&
    // Work at origin can wait there for days, and nobody works on it here.
    task.state.kind !== 'away' &&
    // Otherwise a full project could wait for its own queue for ever.
    !waitsForQueue(task, all)));

type Queued = Task & { state: Extract<Task['state'], { kind: 'queued' }> };
const isQueued = (task: Task): task is Queued => task.state.kind === 'queued';

/** The queue of the project, the first one first. The attempts of a contest stand one after the other. */
export const queueOf = (project: string, all: Task[]): Queued[] =>
  all.filter(isQueued).filter((task) => task.project === project).sort((a, b) => a.state.turn - b.state.turn || a.id - b.id);

/** Where a queued task stands, counted from 1. */
export const placeInQueue = (one: Task, all: Task[]): number => oneEach(queueOf(one.project, all)).findIndex((task) => entryOf(task) === entryOf(one)) + 1;

export function queueWords(task: Task, all: Task[]): string {
  const tasks = waitsForTasks(task, all);
  return `In the queue, place ${placeInQueue(task, all)}. It ${tasks ? `waits for ${tasks}` : 'starts by itself when there is room'}`;
}

/** The task that may leave the queue now. One that waits for other tasks does not block those behind it. */
export function nextInQueue(project: string, all: Task[], limits: Limits): Task | undefined {
  const free = queueOf(project, all).filter((task) => waitsForTasks(task, all) === null);
  // The room of a contest is for all its attempts.
  const begun = free.find((task) => all.some((other) => other.id !== task.id && entryOf(other) === entryOf(task) && isOpen(other) && other.state.kind !== 'queued'));
  return begun ?? (projectIsFull(project, all, limits) ? undefined : free[0]);
}

/** Why the project has no room for one more task, or null when it has. `all` holds the open tasks and the ones they come after. */
export function projectIsFull(project: string, all: Task[], limits: Limits): string | null {
  const open = takingRoom(project, all);
  return open.length >= limits.openTasksPerProject(project)
    ? `${project} already has ${open.length} open tasks: ${open.map((task) => task.id).join(', ')}`
    : null;
}

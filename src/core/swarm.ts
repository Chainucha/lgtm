import { BUILDER, isBeforeYou, isPlanner, type Loop, MAIN, ofStep, workStep } from './loop.ts';
import type { Place } from './place.ts';
import type { Shows } from './proof.ts';
import { type Group, MOST_AGENTS, neverSplit, NO_CHECKS, type PlannedFiles, splitOf } from './split.ts';
import type { NotDone, Task, TaskState } from './task.ts';

/** What one agent says at the end of a piece of the work. `outside` are the files it changed that the plan did not name for it, and `at` is when it said so. */
export type Done = { why: string; proof: string[]; notDone: NotDone[] | null; shows: Shows[]; outside: string[]; at?: number };

/** What the first agent does in the task's own copy: its own parts, then those of the agents that failed, and a clash that Git can't solve. */
export type Job = { kind: 'own' } | { kind: 'rest'; mates: number[] } | { kind: 'clash'; mate: number };

/** The work of an agent beside the first one is over in one of these ways. */
type MateEnd =
  /** It waits until lgtm joins its branch. */
  | { kind: 'finished' }
  /** Git can't join it. `tries` counts what an agent tried in vain. */
  | { kind: 'clash'; files: string[]; why: string; tries: number }
  | { kind: 'joined' }
  /** The first agent does its parts next. */
  | { kind: 'failed'; why: string }
  /** The first agent did its parts. */
  | { kind: 'taken'; why: string }
  /** The task went elsewhere before its work was joined. */
  | { kind: 'left'; why: string };
export type MateAtWork = Extract<TaskState, { kind: 'ready' | 'running' | 'paused' }>;

/** One more agent for the same step, in a copy and on a branch of its own. The first agent is number 1, so this one has a number from 2 on. */
export type Mate = Group & {
  number: number;
  place: Place;
  placeReady: boolean;
  state: MateAtWork | MateEnd;
  done?: Done;
  /** Its newest commit when it was finished. Exactly this is joined. */
  tip?: string;
  /** What became of its copy and its branch. `kept` says why something of them stays. Without it lgtm still has to clean up. */
  cleaned?: { kept?: string };
};

/** `from` is the commit that all of them begin at, and `first` has the parts of the first agent. */
export type Team = { from: string; first: Group; mates: Mate[]; job?: Job; did: (Done & { job: Job })[]; over?: true };

/**
 * You let up to `most` agents do one step of this task at the same time. `byChat` is there when your chat would do that step without it.
 * `split` is the decision, which is made once, when that step begins.
 */
export type Swarm = { most: number; byChat?: true; planned?: PlannedFiles; split?: { why: string } | Team };

type WithSwarm = Pick<Task, 'swarm'>;
/** The agents that share the step, also after they are done with it. */
export const teamOf = ({ swarm }: WithSwarm): Team | undefined => (swarm?.split && 'mates' in swarm.split ? swarm.split : undefined);
/** The same only while they are at it. */
export const teamAtWork = (task: WithSwarm): Team | undefined => {
  const team = teamOf(task);
  return team?.over ? undefined : team;
};

export const isAtWork = (mate: Mate): mate is Mate & { state: MateAtWork } => mate.state.kind === 'ready' || mate.state.kind === 'running' || mate.state.kind === 'paused';
/** Nobody has to do anything for its work any more. */
const isIn = ({ state }: Mate) => state.kind === 'joined' || state.kind === 'taken';

/** What the first agent has to do next, or null when it has nothing to do. */
export function nextJob({ did, mates }: Team): Job | null {
  if (!did.some(({ job }) => job.kind === 'own')) return { kind: 'own' };
  const clash = mates.find(({ state }) => state.kind === 'clash');
  if (clash) return { kind: 'clash', mate: clash.number };
  const failed = mates.filter(({ state }) => state.kind === 'failed');
  return failed.length ? { kind: 'rest', mates: failed.map(({ number }) => number) } : null;
}
/** An agent tried to solve it in vain, and can have left a merge open in the folder of the task. */
const isHalfSolved = ({ state }: Mate) => state.kind === 'clash' && state.tries > 0;
/** The next branch that lgtm joins. The first agent must not be at work in that folder. */
export const nextToJoin = (team: Team): Mate | undefined =>
  (nextJob(team)?.kind === 'own' || team.mates.some(isHalfSolved) ? undefined : team.mates.find(({ state }) => state.kind === 'finished'));
/** All work is done and on the branch of the task. */
export const isWhole = (team: Team): boolean => nextJob(team) === null && team.mates.every(isIn);

const LIST = new Intl.ListFormat('en-GB');
const agentsText = (numbers: number[]) => `${numbers.length === 1 ? 'agent' : 'agents'} ${LIST.format(numbers.map(String))}`;
/** What the step waits for while the first agent has nothing to do, or null when that one can start. */
export function waitsForMates(task: WithSwarm): string | null {
  const team = teamAtWork(task);
  if (!team || nextJob(team)) return null;
  const busy = team.mates.filter(isAtWork).map(({ number }) => number);
  return busy.length ? agentsText(busy) : 'lgtm to join the work of its agents';
}

/** The number of the agent that a view of the task is about. */
export const agentOf = ({ mate = 1 }: Pick<Task, 'mate'>) => mate;
/** How many agents share the step. */
export const agentsIn = (team: Team) => team.mates.length + 1;

/** The task as one of its other agents sees it: the same work, in its own copy. It is only a view and is never saved. */
export function laneOf(task: Task, number: number): Task & { mate: number } | undefined {
  const mate = teamAtWork(task)?.mates.find((one) => one.number === number);
  if (!mate || !isAtWork(mate)) return undefined;
  const { advice: _, question: __, options: ___, ...rest } = task;
  return { ...rest, mate: number, step: workStep(task.loop)!.id, state: mate.state, place: mate.place, placeReady: mate.placeReady, base: teamOf(task)!.from };
}

export const withTeam = (task: Task, team: Team): Task => ({ ...task, swarm: { ...task.swarm!, split: team } });
export function withMate(task: Task, number: number, change: (mate: Mate) => Mate): Task {
  const team = teamOf(task)!;
  return withTeam(task, { ...team, mates: team.mates.map((mate) => (mate.number === number ? change(mate) : mate)) });
}

/** The task goes elsewhere or ends, so nobody works on its parts side by side any more. What is not joined stays on its branch. */
export function leaveTeam(task: Task, why: string): Task {
  const team = teamAtWork(task);
  if (!team) return task;
  const { job: _, ...rest } = team;
  return withTeam(task, { ...rest, over: true, mates: team.mates.map((mate) => (isIn(mate) ? mate : { ...mate, state: { kind: 'left', why: mate.state.kind === 'failed' ? mate.state.why : why } })) });
}

/** The files that the agents changed beside those that the plan named for them, as far as their work is in the result. */
export function outsideFiles(team: Team): { file: string; agent: number }[] {
  const all = [...team.did.map((done) => ({ done, agent: 1 })), ...team.mates.flatMap(({ number, state, done }) => (done && state.kind === 'joined' ? [{ done, agent: number }] : []))];
  return all.flatMap(({ done, agent }) => done.outside.map((file) => ({ file, agent }))).filter((one, i, list) => list.findIndex(({ file, agent }) => file === one.file && agent === one.agent) === i);
}

/** What all of them said, as the one result of the step. */
export function resultOf(team: Team): Omit<Done, 'outside' | 'at'> {
  const own = team.did.filter(({ job }) => job.kind !== 'clash');
  const joined = team.mates.flatMap(({ state, done }) => (state.kind === 'joined' && done ? [done] : []));
  const all = [...own, ...joined];
  const clashes = team.did.length - own.length;
  // Also of those who solved a clash, because they can have left out what did not fit.
  const lists = [...team.did, ...joined].map(({ notDone }) => notDone);
  return {
    why: `${agentsIn(team)} agents did this step at the same time, and lgtm joined their work${clashes ? `. An agent solved ${clashes === 1 ? 'one clash' : `${clashes} clashes`}` : ''}. ${all.map(({ why }) => why.replace(/\.$/, '')).join('. ')}`,
    proof: all.flatMap(({ proof }) => proof),
    // One that did not say anything must not look as if nothing was left out.
    notDone: lists.some((list) => list === null) && !lists.some((list) => list?.length) ? null : lists.flatMap((list) => list ?? []),
    shows: all.flatMap(({ shows }) => shows),
  };
}

/** Why a task of this team can't have a swarm, or null when it can. */
export function swarmProblem(loop: Loop): string | null {
  const work = workStep(loop);
  if (!work) return 'no step does the work before your check';
  return isPlanner(loop, loop.steps[0]!.id) && loop.steps[0] !== work ? null : 'it has no plan of an agent before the work, and only a plan can say which parts are apart';
}

const isFree = ({ loop, step }: Pick<Task, 'loop' | 'step'>) => step === workStep(loop)?.id;
/** Whether the work began once. A task from before lgtm kept that shows it by what its worker said. */
const hasBegun = ({ workBegan, notDone, shows, rounds, fails, loop }: Task) => !!workBegan || notDone !== undefined || shows.length > 0 || !!rounds?.length || !!ofStep(fails, workStep(loop)?.id ?? '');
/** Why it is too late to turn the swarm on or off, or why this task never had that choice. */
export function switchIsOver(task: Task): string | null {
  const { state, contest, loop, step } = task;
  if (contest && !contest.alone) return 'This task is an attempt of a contest, and its attempts already work side by side';
  const isBefore = isBeforeYou(loop, step) && loop.steps.findIndex(({ id }) => id === step) < loop.steps.findIndex(({ id }) => id === workStep(loop)?.id);
  const isStill = isBefore || (isFree(task) && (state.kind === 'queued' || state.kind === 'ready') && !hasBegun(task));
  if (!isStill || state.kind === 'done' || state.kind === 'abandoned' || task.swarm?.split) return 'The work has begun already, so this can not change any more';
  const problem = swarmProblem(loop);
  return problem && `This task can't have a swarm: ${problem}`;
}

/** Why one agent will do all of the work, as far as that is sure before the work begins. Null while several still can. */
export function oneForSure({ loop, step, parts, swarm, swarmOff }: Task, hasChecks: boolean): string | null {
  if (!hasChecks) return NO_CHECKS;
  // The plan is still to come, so only the parts that you gave can rule it out.
  if (loop.steps[0]!.id === step) return parts.length ? neverSplit(parts, hasChecks) : null;
  const split = splitOf({ parts, planned: (swarm ?? swarmOff)?.planned, most: MOST_AGENTS, hasChecks });
  return 'why' in split ? split.why : null;
}

/** Why you can't turn the swarm on or off now, or null when you can. Turning it off is always fine before the work, because your chat can get its step back. */
export function switchProblem(task: Task, hasChecks = true): string | null {
  const over = switchIsOver(task);
  if (over !== null || task.swarm) return over;
  const why = oneForSure(task, hasChecks);
  return why && `A swarm is not possible, because ${why.replace(/^(?:The|All|Parts?)(?= )/, (word) => word.toLowerCase())}`;
}

/** Whether a swarm of this loop needs the agent that does the work of your chat. */
export const swarmNeedsBuilder = (loop: Loop): boolean => workStep(loop)?.who === MAIN || loop.steps.some(({ who }) => who === BUILDER);

/** An agent does the work of your chat, because your chat can't be one of several. Without a swarm your chat does it again. `before` is the swarm until now, or the one that you turned off. */
export function withSwarm(loop: Loop, most: number | null, before?: Swarm): Pick<Task, 'loop' | 'swarm' | 'swarmOff'> {
  const work = workStep(loop)!;
  const change = (who: string): Loop => ({ ...loop, steps: loop.steps.map((step) => (step === work ? { ...step, who } : step)) });
  if (most === null) return { loop: before?.byChat ? change(MAIN) : loop, ...(before && { swarmOff: before }) };
  const byChat = before?.byChat || work.who === MAIN;
  return { loop: work.who === MAIN ? change(BUILDER) : loop, swarm: { ...before, most: Math.min(MOST_AGENTS, Math.max(2, most)), ...(byChat && { byChat: true as const }) } };
}

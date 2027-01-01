import { workStep } from './loop.ts';
import { MOST_AGENTS } from './split.ts';
import { type Limits, mateWaits, waitsFor } from './schedule.ts';
import { agentsIn, type Done, isWhole, laneOf, type Mate, nextJob, nextToJoin, oneForSure, outsideFiles, switchIsOver, switchProblem, type Team, teamAtWork, teamOf } from './swarm.ts';
import { asksOf, isOpen, matesAtWork, type Task, waitsForAnswer } from './task.ts';

/** One agent of a swarm as the page shows it. `says` is what it does now, and `at` when it was done. */
export type AgentLine = { number: number; parts: string[]; says: string; state: 'works' | 'waits' | 'asks' | 'done' | 'stopped'; at?: number };
/**
 * `step` is the one that they share. `most` is null while the swarm is off, and `offers` is how many it would have. `locked` says why you can't change that, and `one` why one agent does the work.
 * `outside` are files that changed although the plan did not name them, and `kept` is what still lies there of an agent's work.
 */
export type SwarmView = { step: string; most: number | null; offers: number; locked: string | null; one?: string; agents: AgentLine[]; outside: { file: string; agent: number }[]; kept: string[] };

const LIST = new Intl.ListFormat('en-GB');
const sentence = (text: string) => text.replace(/\.?$/, '.');

/** How many agents share the step, and how many of them work now. */
export function agentsNow(task: Task): { of: number; atWork: number } | undefined {
  const team = teamAtWork(task);
  return team && { of: agentsIn(team), atWork: matesAtWork(task).length + Number(task.state.kind === 'running') };
}

type Now = Pick<AgentLine, 'says' | 'state'>;
/** What an agent does whose step runs. `task` is the view of it. */
function running(task: Task, parts: string[], job = ''): Now {
  const { state } = task;
  if (waitsForAnswer(task)) return { says: 'Asks you a question', state: 'asks' };
  if (asksOf(task)) return { says: 'Gets your answer', state: 'works' };
  if (state.kind === 'running' && state.waiting) return { says: 'Asks for a permission in the terminal', state: 'asks' };
  const now = job ? undefined : task.parts.find(({ id }) => parts.includes(id) && task.partWork?.[id]?.startedAt !== undefined && task.partWork[id].doneAt === undefined);
  return { says: job || (now && parts.length > 1 ? `Works on ${now.name}` : 'At work'), state: 'works' };
}

function firstNow(task: Task, team: Team, wait: string | null): Now & { at?: number } {
  const { state } = task;
  const job = state.kind === 'running' ? (team.job ?? null) : nextJob(team);
  const clash = job?.kind === 'clash' ? team.mates.find(({ number }) => number === job.mate) : undefined;
  const files = clash?.state.kind === 'clash' ? clash.state.files : [];
  const does = clash ? `Brings the work of agent ${clash.number} together with the rest${files.length ? `. Both changed ${LIST.format(files)}` : ''}`
    : job?.kind === 'rest' ? `Does the parts of ${LIST.format(job.mates.map((mate) => `agent ${mate}`))}` : '';
  if (state.kind === 'running') return running(task, team.first.parts, does);
  const at = team.did.at(-1)?.at;
  if (!job) return { says: 'Done', state: 'done', ...(at !== undefined && { at }) };
  const then = does ? `${does}. ` : '';
  if (state.kind === 'needs-you') return { says: `${then}Stopped`, state: 'stopped' };
  return { says: `${then}${wait ? `Waits for ${wait}` : 'Starts next'}`, state: 'waits' };
}

function mateNow(task: Task, team: Team, mate: Mate, all: Task[], limits: Limits, now: number): Now {
  const { state, number } = mate;
  switch (state.kind) {
    case 'finished':
      return { says: `Done. lgtm joins its work ${nextToJoin(team) && task.state.kind !== 'running' ? 'next' : 'when agent 1 is done'}`, state: 'done' };
    case 'clash':
      return { says: 'Done. Git could not join its work, so agent 1 does that', state: 'done' };
    case 'joined':
      return { says: 'Done and joined', state: 'done' };
    case 'failed':
      return { says: `Stopped. ${sentence(state.why)} Agent 1 does its parts next`, state: 'stopped' };
    case 'taken':
      return { says: `Stopped. ${sentence(state.why)} Agent 1 did its parts`, state: 'stopped' };
    case 'left':
      return { says: `Stopped. ${sentence(state.why)} Its work was not joined`, state: 'stopped' };
    default: {
      const lane = laneOf(task, number)!;
      if (state.kind === 'running') return running(lane, mate.parts);
      const wait = mateWaits(lane, all, limits, now);
      return { says: wait ? `Waits for ${wait}` : mate.placeReady ? 'Starts next' : 'Waits for its copy of the project', state: 'waits' };
    }
  }
}

/** Null for a task that has no swarm and never had the choice, or has it no more. */
export function swarmView(task: Task, all: Task[], limits: Limits, now: number, hasChecks: boolean): SwarmView | null {
  const { swarm, swarmOff, parts } = task;
  const over = isOpen(task) ? switchIsOver(task) : 'The task is over';
  if (!swarm && over !== null) return null;
  const one = swarm?.split ? ('why' in swarm.split ? swarm.split.why : null) : over === null && swarm ? oneForSure(task, hasChecks) : null;
  const team = teamOf(task);
  const nameOf = (id: string) => parts.find((part) => part.id === id)?.name ?? id;
  const isNow = team === teamAtWork(task);
  const wait = team && isNow && (task.state.kind === 'ready' || task.state.kind === 'paused') && !isWhole(team) ? waitsFor(task, all, limits, now) : null;
  const line = (number: number, { parts: ids }: { parts: string[] }, is: Now, done?: Pick<Done, 'at'>): AgentLine => ({ number, parts: ids.map(nameOf), ...is, ...(is.state === 'done' && done?.at !== undefined && { at: done.at }) });
  return {
    step: workStep(task.loop)!.id,
    most: swarm?.most ?? null,
    offers: (swarm ?? swarmOff)?.most ?? MOST_AGENTS,
    locked: over ?? switchProblem(task, hasChecks),
    ...(one !== null && { one }),
    agents: team ? [line(1, team.first, isNow ? firstNow(task, team, wait) : { says: team.did.length ? 'Done' : 'Stopped', state: team.did.length ? 'done' : 'stopped' }, team.did.at(-1)), ...team.mates.map((mate) => line(mate.number, mate, mateNow(task, team, mate, all, limits, now), mate.done))] : [],
    outside: team ? outsideFiles(team) : [],
    kept: (team?.mates ?? []).flatMap(({ cleaned }) => cleaned?.kept ?? []),
  };
}

/** The same for the history and the lists: what the whole step does. */
export function swarmWords(task: Task): string | null {
  const agents = agentsNow(task);
  if (!agents?.atWork) return null;
  const name = workStep(task.loop)!.name;
  return agents.atWork === agents.of ? `${name}, done by ${agents.of} agents at the same time` : `${name}, ${agents.atWork} of ${agents.of} agents ${agents.atWork === 1 ? 'is' : 'are'} at work`;
}

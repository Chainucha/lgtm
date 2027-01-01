import { existsSync } from 'node:fs';
import type { Answer } from '../core/answer.ts';
import { workStep } from '../core/loop.ts';
import { readNotDone } from '../core/not-done.ts';
import type { Place } from '../core/place.ts';
import type { Shows } from '../core/proof.ts';
import { type Limits, mateWaits } from '../core/schedule.ts';
import { outsideOf, splitOf } from '../core/split.ts';
import { type Done, isAtWork, laneOf, type Mate, resultOf, type Team, teamAtWork, teamOf } from '../core/swarm.ts';
import { isOpen, matesAtWork, RETRY_AFTER_MS, type Task } from '../core/task.ts';
import type { Joined } from '../folders/merge.ts';
import type { Agent, Host } from '../host/host.ts';
import type { Store } from '../store/store.ts';
import type { StepModels } from './models.ts';
import type { TokenCounter } from './tokens.ts';

export type SwarmFolders = {
  hasChecks: (task: Task) => boolean;
  /** One for each of these agents, next to the place of the task. Nobody else chooses a place until `use` has saved them. */
  choosePlaces: (task: Task, numbers: number[], use: (places: Place[]) => void) => Promise<void>;
  /** Makes the copy of one agent, from the commit that all of them begin at. It goes on where an earlier server stopped. */
  makeCopy: (task: Task, place: Place, from: string) => Promise<void>;
  changedFiles: (folder: string, from: string, to: string) => Promise<string[]>;
  join: (task: Task, tip: string, message: string) => Promise<Joined>;
  /** Installs the packages in the copy of the task when its lock files are others than at the last time. */
  install: (task: Task) => Promise<void>;
  /** Whether the branch of the task has this commit. */
  has: (task: Task, commit: string) => Promise<boolean>;
  /** Deletes the copy of an agent, and its branch when the branch of the task has its work. It says why something stays, and fails when it is worth another try. */
  clean: (task: Task, mate: Mate) => Promise<string | null>;
};

type Options = {
  store: Store;
  host: Host;
  limits: Limits;
  folders: SwarmFolders;
  models: Pick<StepModels, 'of'>;
  tokens: Pick<TokenCounter, 'over'>;
  commitOf: (folder: string) => Promise<string>;
  /** Moves the agent of a step on by one step, and that of a view too. */
  moveAgent: (lane: Task, state: Extract<Task['state'], { kind: 'running' }>) => Promise<void>;
};

/** About as long as for everything else that a program can block for a moment. */
const MOST_MISSES = 5;

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const agentKey = (task: number, mate: number, run: number) => `${task}/${mate}/${run}`;

/**
 * Moves what a swarm has beside the first agent: the copies, the other agents, the joining, and the cleaning after that.
 * Like the driver it keeps nothing that a new server needs. What it remembers are only failed tries, and the agents that it has to stop.
 */
export function createSwarms({ store, host, limits, folders, models, tokens, commitOf, moveAgent }: Options) {
  const busy = new Set<string>();
  /** How often something failed in a row, and when it may be tried again. */
  const misses = new Map<string, { times: number; notBefore: number }>();
  const following = new Map<string, Agent>();
  /** The tasks that can still have a copy or an agent too many. An ended one is not among the open tasks any more. */
  const unclean = new Set<number>(store.swarms().map(({ id }) => id));
  for (const id of unclean) follow(store.task(id));
  let lastCopy: Promise<unknown> = Promise.resolve();

  /** Several installs at once make a computer stand still. */
  function oneCopyAtATime(work: () => Promise<void>): Promise<void> {
    const turn = lastCopy.then(work);
    lastCopy = turn.catch(() => {});
    return turn;
  }

  const isDue = (key: string) => (misses.get(key)?.notBefore ?? 0) <= Date.now();
  /** Whether it failed so often that waiting does not help. */
  function missed(key: string): boolean {
    const times = (misses.get(key)?.times ?? 0) + 1;
    if (times >= MOST_MISSES) return misses.delete(key);
    misses.set(key, { times, notBefore: Date.now() + RETRY_AFTER_MS });
    return false;
  }

  function follow(task: Task): void {
    for (const { mate, run, agent } of matesAtWork(task)) following.set(agentKey(task.id, mate, run), agent);
  }

  const isUndecided = ({ swarm, step, loop }: Task) => !!swarm && !swarm.split && workStep(loop)?.id === step;

  /** One agent or several, by the rules of `splitOf`. */
  async function decide(id: number): Promise<void> {
    const task = store.task(id);
    const { swarm, parts, place } = task;
    if (!swarm) return;
    const split = splitOf({ parts, planned: swarm.planned, most: swarm.most, hasChecks: folders.hasChecks(task) });
    const why = 'why' in split ? split.why : place.kind !== 'copy' ? 'The task works in your own folder, and only a copy can be shared' : null;
    if ('why' in split || why !== null) return void store.record(id, { kind: 'not-split', why: why! });
    const [first, ...others] = split.groups;
    const from = await commitOf(place.folder);
    await folders.choosePlaces(task, others.map((_, i) => i + 2), (places) => {
      // You may have turned it off or ended the task meanwhile.
      if (isUndecided(store.task(id)) && store.task(id).state.kind === 'ready') store.record(id, { kind: 'split', from, first: first!, mates: others.map((group, i) => ({ ...group, place: places[i]! })) });
    });
  }

  const textFor = (task: Task, { number, parts }: Mate) => `Merge the work of agent ${number}: ${parts.map((id) => task.parts.find((part) => part.id === id)?.name ?? id).join(', ')}`;

  /** All work is joined, so the step is done. */
  function end(task: Task): void {
    const { shows, ...outcome } = resultOf(teamOf(task)!);
    store.recordAll([{ id: task.id, event: { kind: 'shows-set', shows } }, { id: task.id, event: { kind: 'passed', run: task.runs, ...outcome } }]);
  }

  /** Joins one finished branch, while the first agent is not at work in that folder. After a clash that an agent solved the branch is in already, and only the packages can be missing. */
  async function joinNext(task: Task, mate: Mate): Promise<void> {
    const { id } = task;
    const [key, packages] = [`${id}/join`, `${id}/packages`];
    if (!isDue(key) || !isDue(packages)) return;
    try {
      const { state, ...clash } = await folders.join(task, mate.tip!, textFor(task, mate));
      misses.delete(key);
      if (state === 'clash') return void store.record(id, { kind: 'mate-clashed', mate: mate.number, files: [], why: '', ...clash });
    } catch (error) {
      if (missed(key)) store.record(id, { kind: 'join-stuck', why: `lgtm can't join the work of agent ${mate.number} into the branch of the task. ${message(error)}` });
      return;
    }
    let notInstalled: string | undefined;
    try {
      // Another agent can have added packages, and it installed them only in its own copy.
      await folders.install(task);
    } catch (error) {
      if (!missed(packages)) return;
      // The checks decide then, because an agent can repair it and a stopped task can't.
      notInstalled = message(error);
    }
    misses.delete(packages);
    store.record(id, { kind: 'mate-joined', mate: mate.number, ...(notInstalled !== undefined && { notInstalled }) });
  }

  const listsOf = ({ first, mates }: Team) => [first, ...mates].flatMap(({ files }) => files);

  /** The files that this agent changed and the plan did not name for it. The list is no lock, so nobody stops for them. */
  async function outsideIn(task: Task, team: Team, tip: string): Promise<string[]> {
    const changed = await folders.changedFiles(task.place.folder, team.from, tip).catch(() => []);
    const mate = team.mates.find(({ number }) => number === task.mate);
    if (mate) return outsideOf(changed, mate.files);
    if (team.job?.kind === 'own') return outsideOf(changed, team.first.files);
    // The branch has the work of several by now, so only what nobody may have changed counts.
    const known = [...team.did, ...team.mates.flatMap(({ done }) => done ?? [])].flatMap(({ outside }) => outside);
    return outsideOf(changed, [...listsOf(team), ...known]);
  }

  /** The agent of this view gave its result. */
  async function finish(task: Task, run: number, result: Answer, shows: Shows[], text: string): Promise<void> {
    const team = teamAtWork(task)!;
    const isClash = task.mate === undefined && team.job?.kind === 'clash';
    if (!result.passed && !isClash) {
      const event = { kind: 'failed' as const, run, why: result.why, proof: [text] };
      return void store.record(task.id, task.mate === undefined ? event : { kind: 'mate', mate: task.mate, event });
    }
    const tip = await commitOf(task.place.folder);
    const done: Done = { why: result.why, proof: [text], notDone: readNotDone(result.notDone, task.parts), shows, outside: await outsideIn(task, team, tip) };
    if (task.mate !== undefined) return void store.record(task.id, { kind: 'mate-done', mate: task.mate, run, tip, done });
    const { job } = team;
    const other = job?.kind === 'clash' ? team.mates.find(({ number }) => number === job.mate) : undefined;
    const isIn = !other?.tip || (await folders.has(task, other.tip));
    const unsolved = !result.passed ? result.why : isIn ? undefined : `The agent said "${result.why}", but the newest commit of agent ${other.number} is not in the branch of the task`;
    store.record(task.id, { kind: 'own-done', run, done, ...(unsolved !== undefined && { unsolved }) });
  }

  /** Makes the copy of one agent, or starts it, when there is a place for it. */
  async function begin(lane: Task & { mate: number }): Promise<void> {
    const { id, mate } = lane;
    const read = () => laneOf(store.task(id), mate);
    const waits = () => {
      const now = read();
      return !now || now.state.kind === 'running' || mateWaits(now, store.tasksInPlay(), limits, Date.now()) !== null;
    };
    if (waits()) return;
    if (!lane.placeReady) {
      return oneCopyAtATime(async () => {
        // Another agent can have taken the place while the copies before this one were made.
        if (waits()) return;
        try {
          await folders.makeCopy(lane, lane.place, lane.base!);
          store.record(id, { kind: 'mate', mate, event: { kind: 'place-ready' } });
        } catch (error) {
          store.record(id, { kind: 'mate', mate, event: { kind: 'place-failed', why: `Its copy of the folder could not be made. ${message(error)}` } });
        }
      });
    }
    const over = await tokens.over(id);
    if (over) {
      // While the first agent works, the task itself stops before its next start. Without this it would wait for an agent that never begins.
      const { state } = store.task(id);
      if (!waits() && (state.kind === 'ready' || state.kind === 'paused')) store.record(id, { kind: 'over-limit', ...over });
      return;
    }
    const model = await models.of(id);
    if (waits()) return;
    store.record(id, { kind: 'mate', mate, event: { kind: 'started', model } });
    const now = read();
    if (now?.state.kind === 'running') await move(now);
  }

  async function move(lane: Task & { mate: number }): Promise<void> {
    const { folder } = lane.place;
    if (lane.placeReady && !existsSync(folder)) return void store.record(lane.id, { kind: 'mate', mate: lane.mate, event: { kind: 'place-failed', why: `Its folder ${folder} is gone` } });
    if (lane.state.kind !== 'running') return begin(lane);
    await moveAgent(lane, lane.state);
    // So that it is stopped when the task goes on without it.
    follow(store.task(lane.id));
  }

  /** Nothing goes on in a copy any more that is deleted here. */
  async function clean(task: Task, mate: Mate): Promise<void> {
    const key = `${task.id}/${mate.number}/clean`;
    if (!isDue(key)) return;
    let kept: string | null;
    try {
      // An agent of an earlier server can still be at work there.
      await host.removeLeftovers();
      kept = await folders.clean(task, mate);
    } catch (error) {
      if (!missed(key)) return;
      kept = message(error);
    }
    misses.delete(key);
    store.record(task.id, { kind: 'mate-cleaned', mate: mate.number, ...(kept !== null && { kept }) });
  }

  const isToClean = ({ state, cleaned }: Mate) => !cleaned && (state.kind === 'joined' || state.kind === 'taken' || state.kind === 'left');

  async function once(key: string, work: () => Promise<void>): Promise<void> {
    if (busy.has(key)) return;
    busy.add(key);
    try {
      await work();
    } catch (error) {
      console.error(`Swarm ${key}: ${message(error)}`);
    } finally {
      busy.delete(key);
    }
  }

  return {
    isUndecided,
    decide,
    end,
    joinNext,
    finish,

    /** It still deletes the copies of a task that ended, or finishes one that it was making. */
    worksOn: (id: number) => (teamOf(store.task(id))?.mates ?? []).some((mate) => isToClean(mate) || busy.has(`${id}/${mate.number}`)),

    async round(): Promise<void> {
      const open = store.openTasks();
      for (const task of open) if (teamOf(task)) unclean.add(task.id);
      const wanted = new Set(open.flatMap((task) => matesAtWork(task).map(({ mate, run }) => agentKey(task.id, mate, run))));
      await Promise.all([...following].filter(([key]) => !wanted.has(key)).map(async ([key, agent]) => {
        following.delete(key);
        await host.stopAgent(agent).catch(() => {});
      }));
      await Promise.all([...unclean].map(async (id) => {
        const task = store.hasTask(id) ? store.task(id) : undefined;
        const mates = (task && teamOf(task)?.mates) ?? [];
        if (!task || (!isOpen(task) && !mates.some(isToClean))) return void unclean.delete(id);
        await Promise.all(mates.map((mate) => once(`${id}/${mate.number}`, async () => {
          const lane = isAtWork(mate) ? laneOf(task, mate.number) : undefined;
          if (lane) return move(lane);
          // After the copy that is made now, because that can be this one.
          if (isToClean(mate)) await oneCopyAtATime(() => clean(task, mate));
        })));
      }));
    },
  };
}

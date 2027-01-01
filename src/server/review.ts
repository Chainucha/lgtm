import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Alert, alertOf, showsUntold } from '../core/alert.ts';
import { type FileChange, sameLines } from '../core/changes.ts';
import { branchOf } from '../core/place.ts';
import { leftOutWords, type Rung, type Said, saidBy } from '../core/help.ts';
import { attemptWord, entryOf, alsoDecided, isHeldForDatabase, isUndecided, oneEach, stateOfContest, type Letter } from '../core/contest.ts';
import { circleProblem } from '../core/links.ts';
import { isAtOrigin, type Landing } from '../core/landing.ts';
import { isBeforeYou, landingOf, type Rounds, type Step, workStep, YOU } from '../core/loop.ts';
import { type HistoryRow, type PathLine, pathOf } from '../core/path.ts';
import { isModelName } from '../core/models.ts';
import type { Found } from '../core/risky.ts';
import type { OverLimit } from '../core/weigh.ts';
import { type Against, type CheckResult, type Difference, type Evidence, isUnproven, judge, type Judged, type ShowsResult } from '../core/proof.ts';
import { goesOnWords, isWaiting, type Limits, neverReady, placeInQueue, queueWords, takingRoom, waitsFor, waitsForTasks } from '../core/schedule.ts';
import { type Summary, summaryOf } from '../core/summary.ts';
import { answerText, asksOf, doneWords, fixStep, isOpen, NotAllowed, type Part, type PartWork, type PullRequest, questionOf, retryStep, roundOf, roundsNow, stepOf, stoppedTerminal, type Task, tryAgain, waitsForAnswer } from '../core/task.ts';
import { failedWords, helpOf, type Round } from '../core/rounds.ts';
import type { TestChange } from '../core/test-list.ts';
import { agentsNow, type SwarmView, swarmView, swarmWords } from '../core/swarm-view.ts';
import { swarmNeedsBuilder, switchProblem } from '../core/swarm.ts';
import { type Times, timesOf } from '../core/times.ts';
import type { MergeTrouble } from '../folders/merge.ts';
import { answerWords, type MessageView, viewMessage, waitsForChat, whyUntold } from '../core/message.ts';
import { portIsFree } from '../folders/place.ts';
import { type AdviceView, viewAdvice } from './adviser.ts';
import { createFoundIn } from './found.ts';
import type { StepChoice, StepModels } from './models.ts';
import type { TokenCounter, TokensView } from './tokens.ts';
import { type Picture, readPictures } from './pictures.ts';
import type { Project } from '../store/files.ts';
import type { Comment, Store } from '../store/store.ts';

export type StepLine = Pick<Step, 'name' | 'who' | 'does'> & { state: 'past' | 'now' | 'next' };
/** One attempt beside the others. `says` is what it does, in a word or two. */
export type AttemptLine = { id: number; letter: Letter; says: string; alert: Alert; state: Task['state']['kind']; changedAt: number };
/** `alone` means that the others ended. `letter` and `way` are of the attempt that the line is about. */
/** `of` counts the attempts that you removed too, and `attempts` does not have them. */
export type ContestLine = { id: number; letter: Letter; of: number; way: string; alone: boolean; picked?: true; attempts: AttemptLine[] };
export type TaskLine = {
  /** For a contest without a pick this is the number of its first attempt, and the line stands for all of them. It has the steps and the question of the one that matters most now. */
  id: number;
  title: string;
  project: string;
  team: string;
  /** The branch it merges into, only when that is not the main branch. */
  target?: string;
  now: string;
  alert: Alert;
  open: boolean;
  /** A question waits for your answer. */
  asks: boolean;
  /** The agent that asks it. Without one your chat does. */
  asker?: string;
  /** The number of that question. */
  questionNumber?: number;
  /** You answered its agent, which did not go on yet. */
  answered?: true;
  /** Your chat did not get what it has to hear, and `now` says why. */
  untold: boolean;
  /** Your chat has this step to do, but did not read that yet. */
  waitsForChat?: true;
  changedAt: number;
  state: Task['state']['kind'];
  contest?: ContestLine;
  /** Only for a task in the queue: its place there from 1, and when it came. `open` tasks take up room in the project. `limit` is null when lgtm can't read how many may. */
  queue?: { place: number; since: number; open: number; limit: number | null };
  steps: StepLine[];
  /** Only while a task in a loop is in one of its rounds. */
  round?: { number: number; of: Rounds };
  /** When the agent on this step last gave a sign of life. Null when no agent works on it. */
  heardAt: number | null;
  /** Only while several agents share its step. */
  agents?: { of: number; atWork: number };
  /** How many decisions lgtm had proof for when it last checked, or null before the first check. */
  proven: number | null;
  decisions: number;
  /** The tasks this one waits for. The list always holds them for an open task, not for an ended one. */
  after: number[];
  /** Why it waits for each of them. A link from before links had a reason has none. */
  afterWhy?: Record<number, string>;
  /** How its work looks, small enough for a list. Lists are mostly read on a phone, so a picture at that width comes first. */
  picture: Picture | null;
  /** The same at the width of a computer, for a large place. */
  wide: Picture | null;
};

/** How the same page looked earlier, at each width, and what is different now. `note` says why there is no picture. */
export type Older = Pick<Against, 'label' | 'note'> & { looks: { picture: Picture; difference: Difference | null }[] };

/** A thing lgtm looked at, with how it looked earlier. Evidence from before lgtm compared pictures has nothing in `against`. */
export type Shown = Omit<ShowsResult, 'pictures' | 'against'> & { pictures: Picture[]; against: Older[]; /** It had pictures, and none is left. When you deleted them, or null when nobody knows, such as after going back to a backup. */ deletedAt?: number | null };

/**
 * A round that failed. `step` is the name of the one that failed, and `isOld` means that it was before you last looked. `help` is what lgtm asked after it,
 * and `leftOut` says what it could not ask.
 */
export type RoundLine = Pick<Round, 'number' | 'at' | 'did'> & { step: string; failed: string[]; isOld: boolean; help?: { rung: Rung; said: Said[] }; leftOut?: string };

/** A contest with everything about each of its attempts. */
export type ContestReview = {
  line: TaskLine;
  attempts: (Review & {
    /** Its plan changes the database, so it waits until you let it go on alone. */
    heldForDatabase: boolean;
  })[];
};

export type Review = Omit<TaskLine, 'decisions'> & {
  /** Only for a task in a loop: how many rounds it may have, and those that failed, the oldest first. `reached` is the round that reached the goal, while nothing came after it. */
  rounds?: { of: Rounds; reached: number | null; failed: RoundLine[] };
  /** The page may approve or ask for changes only while this is true. */
  yourTurn: boolean;
  canRetry: boolean;
  /** The commit your yes would count for, or null when the project has no branch for the task. */
  commit: string | null;
  /** The id of the step where another try would begin. */
  retryStep: string;
  /** The same when you say what should be different. */
  changeStep: string;
  /** The task waits for you in a terminal, not on this page. */
  asksInTerminal: boolean;
  /** What became of your last answer, or why your chat was not told of its step. */
  message: MessageView | null;
  question: string | null;
  /** Only a question of an agent has one. An answer names it, because the same words can come twice. */
  questionNumber?: number;
  /** Answers to choose from, or none. */
  options: string[];
  /** The content of the folder that this page shows. An approval names it, so it can't cover something newer. */
  version: string;
  run: number | null;
  /**
   * `look` names what is shown for the decision. `looked` means you saw exactly that since your last answer, on any of your devices.
   * `same` means you saw exactly that before your last answer already.
   */
  decisions: (Omit<Judged, 'shows'> & { shows: Shown[]; look: string; looked: boolean; same: boolean })[];
  checks: CheckResult[];
  /** What was left out of a part is in `inShort`. */
  parts: (Part & PartWork & { approved: boolean })[];
  /** While you check: risky changes that lgtm found in the files itself. Each needs a yes of its own, like a high-risk part. */
  found: (Found & { approved: boolean })[];
  comments: Comment[];
  files: FileChange[];
  /** While you check again: what you asked for the last time, and what is different since then. */
  since: { at: number; approved: boolean; asked: Pick<Comment, 'decision' | 'text'>[]; files: FileChange[] } | null;
  /** Tests that ran before this task began and do not run now. Null when lgtm has no list from then. */
  tests: TestChange | null;
  times: Times;
  /** Null while it used nothing yet. */
  tokens: TokensView | null;
  /** The task used more weighted tokens than it may, and stopped before its next step. */
  overLimit: OverLimit | null;
  overlaps: { task: number; title: string; files: string[] }[];
  site: { address: string; running: boolean; start: string } | null;
  folder: string;
  /** What the worker says about the work. It is never proof. */
  summary: { who: string; why: string; proof: string[] } | null;
  /** What was done, checked and not done, and what waits for you. */
  inShort: Summary;
  advice: AdviceView | null;
  /** What an agent would fix before the task goes on, after your yes. `run` names the look that found it, and `back` the step that would fix it. */
  remarks: { run: number; list: string[]; back: string } | null;
  /** The branch that the work goes to, or null when Git can't tell. */
  mergesInto: string | null;
  /** What happens with the work after your yes. Null means that you merge it by hand. */
  landing: Landing | null;
  /** False when there was nothing to merge. */
  landed: boolean;
  pullRequest: PullRequest | null;
  /** The work waits at origin, and you can still send it back. */
  isAway: boolean;
  /** While you check: files that are in no commit of the task's branch, so lgtm would not merge them. */
  leftOut: string[];
  /** While you check: what would stop the merge right now, or null when nothing would. */
  mergeTrouble: MergeTrouble | null;
  /** While you check: commits of your main branch that origin does not have, and that go there with the work. */
  goesAlong: string[];
  /** The steps with who does them, how many tries they have and where they go back to. */
  loop: Step[];
  /** The model of each step that an agent does, while the task is open. `modelNames` are the ones you can choose. */
  models: StepChoice[];
  modelNames: string[];
  /** What really happened, oldest first. The last line is where the task is now. */
  path: PathLine[];
  /** When the usage limit ends, while the task waits for that. */
  pausedUntil: number | null;
  /** The next step can't start yet, for example because of another task. */
  waits: boolean;
  /** Only when several agents may do the work, or when you can still say so. */
  swarm: SwarmView | null;
  /** An open task that this one could wait for, as an example in the command. */
  couldWaitFor: number | null;
};

type MergeState = { state: 'merged' | 'waiting'; into: string } | { state: 'no-target'; into: string; wasMerged?: boolean } | { state: 'no-branch' };

type Options = {
  proofFolder: string;
  store: Store;
  limits: Limits;
  silentAfterMs: (project: string) => number;
  projectOf: (id: string) => Project;
  /** The name of the team a project uses now, for a task that did not keep its own. */
  teamOf: (project: string) => string;
  versionOf: (folder: string) => Promise<string>;
  /** The branch that a task merges into. */
  targetOf: (task: Task) => Promise<string>;
  /** The main branch of a project, or null when nothing says which one it is. */
  mainOf: (project: string) => Promise<string | null>;
  /** Asked only for a task that is done. */
  mergeStateOf: (project: string, branch: string, task: Task) => Promise<MergeState>;
  /** The newest commit on the task's branch, or null without a branch. */
  newestCommit: (task: Task) => Promise<string | null>;
  leftOut: (task: Task) => Promise<string[]>;
  mergeTrouble: (task: Task, landing: Landing) => Promise<MergeTrouble | null>;
  goesAlong: (task: Task, landing: Landing) => Promise<string[]>;
  changesSince: (folder: string, commit: string) => Promise<{ version: string; files: FileChange[] }>;
  changesBetween: (folder: string, from: string, to: string) => Promise<FileChange[]>;
  testsOf: (task: Task) => Promise<TestChange | null>;
  models: StepModels;
  tokens: Pick<TokenCounter, 'of'>;
  /** Ends the agent or the checks of a task that no longer goes on. */
  stopWork: (task: Task) => Promise<void>;
  /** Whether Claude finds the agent that does the work of your chat in a swarm. */
  hasBuilder: (folder: string) => boolean;
};

/** The page asks for the list every few seconds. Git doesn't have to answer each time. */
const GIT_KEPT_MS = 15_000;
const LONGEST_PATCH = 100_000;
const shorten = (file: FileChange): FileChange =>
  file.patch.length > LONGEST_PATCH ? { ...file, patch: `${file.patch.slice(0, LONGEST_PATCH)}\n… (cut, see the file in your editor)` } : file;

export type Reviews = ReturnType<typeof createReviews>;

/** Two requests of one window can arrive in the wrong order when it closes. The numbers of a window only go up. */
type Order = { window: string; number: number };

export function createReviews({ proofFolder, store, limits, silentAfterMs, projectOf, teamOf, versionOf, changesSince, changesBetween, testsOf, targetOf, mainOf, mergeStateOf, newestCommit, leftOut, mergeTrouble, goesAlong, models, tokens, stopWork, hasBuilder }: Options) {
  /** The newest choice of a model for each step of a task. */
  const newest = new Map<string, Order>();
  const foundIn = createFoundIn({ projectOf, changesSince, changesBetween });
  const merges = new Map<number, { at: number; state: Promise<MergeState | null> }>();
  /** Null when git can't tell, for example because the project folder is gone. */
  function mergeOf(task: Task): Promise<MergeState | null> {
    const landing = landingOf(task.loop);
    // Git here can't tell what became of work at origin, and the task ended only after lgtm saw it there.
    if (task.state.kind !== 'done' || landing?.kind === 'push' || isAtOrigin(landing)) return Promise.resolve(null);
    const known = merges.get(task.id);
    if (known && Date.now() - known.at < GIT_KEPT_MS) return known.state;
    const state = (async (): Promise<MergeState> => {
      const found = await mergeStateOf(projectOf(task.project).folder, branchOf(task.id), task);
      // lgtm merged it there itself, so the target was yours to delete. Commits after your yes are still nowhere else.
      const wasMerged = found.state === 'no-target' && landing?.kind === 'here' && (await newestCommit(task)) === task.approvedCommit;
      return wasMerged ? { ...found, wasMerged } : found;
    })().catch(() => null);
    merges.set(task.id, { at: Date.now(), state });
    return state;
  }

  const mains = new Map<string, { at: number; name: Promise<string | null> }>();
  /** Where the work goes, only when that is not the main branch. */
  async function otherTarget({ project, target }: Task): Promise<string | undefined> {
    if (target === undefined) return undefined;
    let known = mains.get(project);
    if (!known || Date.now() - known.at >= GIT_KEPT_MS) mains.set(project, (known = { at: Date.now(), name: (async () => mainOf(project))().catch(() => null) }));
    return target === (await known.name) ? undefined : target;
  }

  const isUntold = (task: Task) => showsUntold(task, silentAfterMs(task.project), Date.now(), store.tasksInPlay());

  function now(task: Task, merge: MergeState | null): string {
    const { state } = task;
    const step = stepOf(task);
    if (isUntold(task)) return whyUntold(task)!.replaceAll('`', '');
    switch (state.kind) {
      case 'queued':
        return queueWords(task, store.tasksInPlay());
      case 'needs-you':
        return `Stopped at ${step.name}. ${state.why}${task.advice?.kind === 'given' ? '. The adviser answered' : ''}`;
      case 'remarks':
        return `${step.name} passed, but would fix ${state.list.length === 1 ? 'one thing' : `${state.list.length} things`} first`;
      case 'your-turn':
        return 'Ready for you to check';
      case 'running':
        if (stoppedTerminal(task)) return stoppedTerminal(task)!;
        if (asksOf(task) && !state.waiting) return goesOnWords(task, store.tasksInPlay(), limits);
        if (waitsForChat(task)) return `${step.name} waits until your chat is free`;
        if (!state.waiting && swarmWords(task)) return swarmWords(task)!;
        return state.waiting ? `${step.who} asks for a permission in the terminal` : `${step.name}, done by ${step.who === 'main' ? 'your terminal' : step.who}`;
      case 'paused':
      case 'ready': {
        const all = store.tasksInPlay();
        if (swarmWords(task)) return swarmWords(task)!;
        if (state.kind === 'paused' && state.why === undefined && state.until > Date.now() && !waitsForTasks(task, all)) {
          return `Waits for the usage limit until ${new Date(state.until).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`;
        }
        const wait = waitsFor(task, all, limits, Date.now());
        return wait ? `${step.name} waits for ${wait}` : `${step.name} starts next`;
      }
      case 'done':
        if (merge?.state === 'waiting') return `Done. Merge ${branchOf(task.id)} into ${merge.into} when you want it`;
        if (merge?.state === 'merged') return `Done and merged into ${merge.into}`;
        if (merge?.state === 'no-target') return `Done, but the branch ${merge.into} is gone, and the work is only on ${branchOf(task.id)}`;
        // Without a branch there was nothing to merge.
        return merge || landingOf(task.loop)?.kind === 'here' ? 'Done' : doneWords(task);
      case 'away':
        return state.says;
      case 'abandoned':
        return `Abandoned. ${state.why}`;
      default:
        return state satisfies never;
    }
  }

  function limitOf(project: string): number | null {
    try {
      return limits.openTasksPerProject(project);
    } catch {
      return null;
    }
  }

  function queueIn(task: Task): Pick<TaskLine, 'queue'> {
    const { state, project } = task;
    if (state.kind !== 'queued') return {};
    const all = store.tasksInPlay();
    return { queue: { place: placeInQueue(task, all), since: state.since, open: takingRoom(project, all).length, limit: limitOf(project) } };
  }

  function picturesOf(id: number, evidence: Evidence | null): Pick<TaskLine, 'picture' | 'wide'> {
    const files = evidence?.shows.flatMap(({ pictures }) => pictures) ?? [];
    const read = (file: string | undefined) => (evidence && file !== undefined ? (readPictures(proofFolder, id, evidence.run, [file])[0] ?? null) : null);
    const isPhone = (name: string) => name.includes('phone');
    return { picture: read(files.find(isPhone) ?? files[0]), wide: read(files.find((name) => !isPhone(name))) };
  }

  const needOf = (task: Task): Alert => alertOf(task, silentAfterMs(task.project), Date.now(), store.tasksInPlay());

  function contestOf(task: Task, changes: ReadonlyMap<number, number>): Pick<TaskLine, 'contest'> {
    const { contest } = task;
    if (!contest) return {};
    const attempts = store.attemptsOf(task.id).map((one): AttemptLine => ({
      id: one.id, letter: one.contest!.letter, says: attemptWord(one), alert: needOf(one), state: one.state.kind, changedAt: changes.get(one.id) ?? 0,
    }));
    return { contest: { id: contest.id, letter: contest.letter, of: contest.of, way: contest.way, alone: !!contest.alone, ...(contest.picked && { picked: true }), attempts } };
  }

  /** The number that stands for a task in the lists. */
  const shownAs = (id: number): number => (isUndecided(store.task(id)) ? entryOf(store.task(id)) : id);
  function linksOf({ after, afterWhy }: Task): Pick<TaskLine, 'after' | 'afterWhy'> {
    return {
      after: [...new Set(after.map(shownAs))],
      ...(afterWhy && { afterWhy: Object.fromEntries(Object.entries(afterWhy).map(([id, why]) => [shownAs(Number(id)), why])) }),
    };
  }

  /** One line for all attempts, until you picked one. Then it is the line of that one. */
  async function entryLine(task: Task, changes: ReadonlyMap<number, number>): Promise<TaskLine> {
    const attempts = store.attemptsOf(task.id);
    const alone = attempts.find(({ contest }) => contest?.alone);
    if (alone || !task.contest) return lineOf(alone ?? task, changes);
    const { words, alert, leads } = stateOfContest(attempts, needOf);
    const line = await lineOf(leads, changes);
    return {
      ...line, id: task.contest.id, alert, changedAt: Math.max(...line.contest!.attempts.map(({ changedAt }) => changedAt)),
      now: line.asks ? `Attempt ${leads.contest!.letter}: ${line.now}` : line.queue ? line.now : words,
    };
  }

  const changesAt = (rows: { task: Task; changedAt: number }[]) => new Map(rows.map(({ task, changedAt }) => [task.id, changedAt]));

  async function lineOf(task: Task, changes: ReadonlyMap<number, number>): Promise<TaskLine> {
    const [merge, target] = await Promise.all([mergeOf(task), otherTarget(task)]);
    const at = task.loop.steps.findIndex((step) => step.id === task.step);
    const evidence = store.evidence(task.id);
    const asked = questionOf(task);
    const round = roundOf(task);
    return {
      id: task.id,
      title: task.title,
      project: task.project,
      team: task.team ?? teamOf(task.project),
      ...(target !== undefined && { target }),
      state: task.state.kind,
      ...queueIn(task),
      steps: task.loop.steps.map(({ name, who, does }, i) => ({ name, who, ...(does && { does }), state: task.state.kind === 'done' || i < at ? 'past' : i === at ? 'now' : 'next' })),
      ...(round && { round }),
      ...(isOpen(task) && agentsNow(task) && { agents: agentsNow(task)! }),
      heardAt: task.state.kind === 'running' ? (task.state.heardAt ?? null) : null,
      proven: evidence && judge(task.decisions, evidence, evidence.version).filter(({ verdict }) => verdict === 'proven').length,
      decisions: task.decisions.length,
      ...linksOf(task),
      ...contestOf(task, changes),
      ...picturesOf(task.id, evidence),
      now: asked ? `${asked.asker ? `${asked.asker} asks you` : 'Question for you'}: ${asked.question}` : now(task, merge),
      alert: merge?.state === 'waiting' || (merge?.state === 'no-target' && !merge.wasMerged) ? 'amber' : needOf(task),
      open: isOpen(task),
      asks: isOpen(task) && asked !== null,
      ...(asked?.asker && { asker: asked.asker }),
      ...(asked?.number !== undefined && { questionNumber: asked.number }),
      ...(asksOf(task) && !waitsForAnswer(task) && { answered: true }),
      untold: isUntold(task),
      ...(waitsForChat(task) && { waitsForChat: true }),
      changedAt: changes.get(task.id) ?? 0,
    };
  }

  const changesOf = async (task: Task) =>
    task.base && task.placeReady ? changesSince(task.place.folder, task.base) : { version: '', files: [] };

  /** Only tasks that meet in the same branch. */
  async function overlapsOf(task: Task, code: Promise<{ files: FileChange[] }>): Promise<Review['overlaps']> {
    const goesTo = (one: Task) => targetOf(one).catch(() => null);
    const mine = await goesTo(task);
    const others = store.openTasks().filter((other) => entryOf(other) !== entryOf(task) && other.project === task.project);
    const all = await Promise.all(
      others.map(async (other) => {
        if ((await goesTo(other)) !== mine) return { task: other.id, title: other.title, files: [] };
        const changes = await changesOf(other).catch(() => ({ files: [] }));
        return { task: other.id, title: other.title, files: sameLines((await code).files, changes.files) };
      }),
    );
    return all.filter((overlap) => overlap.files.length > 0);
  }

  async function siteOf({ project, place }: Task): Promise<Review['site']> {
    const { site } = projectOf(project);
    if (!site || place.kind === 'none') return null;
    const address = place.kind === 'copy' ? `http://${place.address}:${place.firstPort}` : site.address;
    const { port, protocol } = new URL(address);
    const number = port || (protocol === 'https:' ? '443' : '80');
    return { address, running: !(await portIsFree(Number(number))), start: site.run.replaceAll('{port}', number) };
  }

  function withPictures({ against = [], ...shows }: ShowsResult, task: number, run: number): Shown {
    const read = (file: string | null) => (file === null ? [] : readPictures(proofFolder, task, run, [file]));
    const pictures = readPictures(proofFolder, task, run, shows.pictures);
    const deletedAt = shows.pictures.length > 0 && !pictures.length ? store.cleaning.picturesDeletedAt(task) : undefined;
    return {
      ...shows,
      pictures,
      ...(deletedAt !== undefined && { deletedAt }),
      against: against.map(({ label, note, pictures, differences }) => ({
        label, note, looks: pictures.flatMap((file, i) => read(file).map((picture) => ({ picture, difference: differences[i] ?? null }))),
      })),
    };
  }

  /** The newest one, because work that waits for other work is often started right after it. */
  const couldWaitFor = (task: Task): number | null =>
    isOpen(task)
      ? (store.openTasks().findLast((other) => entryOf(other) !== entryOf(task) && !task.after.includes(other.id) && !circleProblem(task.id, [other.id], (id) => store.task(id).after))?.id ?? null)
      : null;

  function roundsOf(task: Task): Review['rounds'] {
    const { loop, rounds = [], roundsBefore = 0, step } = task;
    if (loop.rounds === undefined) return undefined;
    const nameOf = (id: string) => loop.steps.find((one) => one.id === id)?.name ?? id;
    return {
      of: loop.rounds,
      reached: isBeforeYou(loop, step) ? null : roundsNow(task).length + 1,
      failed: rounds.map((round, i) => {
        const { number, at, did, leftOut = [], noFacts } = round;
        const skipped = leftOutWords(leftOut, noFacts);
        const help = helpOf(round);
        return {
          number, at, did, step: nameOf(round.step), failed: round.failed.map((one) => (one.kind === 'review' && one.says) || failedWords([one])), isOld: i < roundsBefore,
          ...(help && { help: { rung: help.rung, said: saidBy(help) } }), ...(skipped && { leftOut: skipped }),
        };
      }),
    };
  }

  /** The attempts that still run beside this one, before you pick. */
  const rivalsOf = (task: Task): Task[] => (isUndecided(task) ? store.attemptsOf(task.id).filter((one) => one.id !== task.id && isOpen(one)) : []);

  /** What changes several attempts ends the work of those that it ended. */
  async function withRivals(id: number, save: () => void): Promise<void> {
    const before = store.attemptsOf(id).filter(isOpen);
    save();
    await Promise.all(before.filter((one) => !isOpen(store.task(one.id))).map(stopWork));
  }

  const yourTurn = (id: number) => {
    const task = store.task(id);
    const picked = task.state.kind === 'abandoned' && task.contest && store.attemptsOf(id).find(({ contest }) => contest!.alone);
    if (picked) throw new NotAllowed(`Attempt ${picked.contest!.letter} goes on already, so this one ended. Load the page again`);
    if (task.state.kind !== 'your-turn') throw new NotAllowed('This task no longer waits for your check. Load the page again');
    return { task, approved: task.state.approved };
  };

  /** When you last sent the work on or back. A yes to one of several parts does neither. */
  function answersOf(task: Task, path: PathLine[]): { at: number; approved: boolean }[] {
    const yours = task.loop.steps.find(({ who }) => who === YOU)?.id;
    return path.flatMap(({ go }) => (go && go.step === yours && go.went !== 'now' ? [{ at: go.to, approved: go.went === 'passed' }] : []));
  }

  async function sinceOf(task: Task, answers: { at: number; approved: boolean }[], code: Promise<{ files: FileChange[] }>, comments: Comment[]): Promise<Review['since']> {
    const [before, last] = [answers.at(-2), answers.at(-1)];
    if (!last) return null;
    const seen = store.allEvidence(task.id).findLast(({ at }) => at <= last.at);
    if (!seen?.commit) return null;
    // The commit is gone when somebody cleaned up the branch.
    const now = await changesSince(task.place.folder, seen.commit).catch(() => null);
    if (!now) return null;
    const { files } = await code;
    // Newer work from the main branch is not a change of this task.
    const own = seen.base === task.base ? now.files : now.files.filter(({ path }) => files.some((file) => file.path === path));
    const asked = comments.filter(({ sent, at }) => sent && at <= last.at && at > (before?.at ?? 0)).map(({ decision, text }) => ({ decision, text }));
    return { ...last, asked: last.approved ? [] : asked, files: own.map(shorten) };
  }

  /** A test that passes again is the same proof. When nothing shows a decision, only the code can, so every change of the code counts. */
  function lookOf(task: Task, { decision, verdict, outOfDate, shows, ruling }: Judged, run: number | undefined, comments: Comment[], version: string): string {
    const pictureOf = (file: string) => {
      const path = join(proofFolder, String(task.id), String(run), file);
      return existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex') : 'gone';
    };
    const seen = shows.map(({ kind, what, name, says, result, note, pictures }) => [kind, what, name, says?.text, result, note, pictures.map(pictureOf)]);
    const said = comments.filter((comment) => comment.sent && comment.decision === decision.id).length;
    // Without proof of this code you can only judge the code itself, so other code is something else to look at.
    const code = outOfDate || verdict === 'claim only' || verdict === 'not judged' ? version : '';
    return createHash('sha256').update(JSON.stringify([decision.text, verdict, seen, said, code, ...(ruling ? [ruling.says] : [])])).digest('hex');
  }

  const reviews = {
    /** A contest is one of them. */
    list(): Promise<TaskLine[]> {
      const rows = store.recentTasks();
      return Promise.all(oneEach(rows.map(({ task }) => task)).map((task) => entryLine(task, changesAt(rows))));
    },

    /** Any attempt names its contest. One after the other, because each asks Git many things. */
    async readContest(id: number): Promise<ContestReview> {
      const all = store.attemptsOf(id);
      if (!all[0]!.contest) throw new NotAllowed(`Task ${id} is no contest`);
      const attempts: ContestReview['attempts'] = [];
      for (const task of all) attempts.push({ ...(await reviews.read(task.id)), heldForDatabase: isHeldForDatabase(task) });
      return { line: await entryLine(all[0]!, changesAt(store.recentTasks())), attempts };
    },

    async pickNone(id: number): Promise<void> {
      const open = store.attemptsOf(id).filter(isOpen);
      if (!open.length || !open.every(isUndecided)) throw new NotAllowed('This contest is over already. Load the page again');
      await withRivals(id, () => store.abandonAll(id, 'You picked none of the attempts'));
    },

    /** For an attempt that only waits until it is the only one. It is no yes, and you check its work later. */
    async goOnAlone(id: number): Promise<void> {
      const task = store.task(id);
      if (!isHeldForDatabase(task)) throw new NotAllowed('This attempt does not wait for that any more. Load the page again');
      await withRivals(id, () => void store.recordAll(rivalsOf(task).map((one) => ({ id: one.id, event: { kind: 'abandoned', why: `You let attempt ${task.contest!.letter} go on alone` } }))));
    },

    async read(id: number): Promise<Review> {
      const task = store.task(id);
      // Read before the code. A commit made in between then makes your yes fail, and never counts unseen.
      const commit = await newestCommit(task);
      const evidence = store.evidence(id);
      const comments = store.comments(id);
      const looks = store.looks.of(id);
      const history = store.history(id);
      const work = workStep(task.loop);
      const said = history.findLast((line) => line.step === work?.id && line.went === 'well');
      const approved = task.state.kind === 'your-turn' && (task.state.commit ?? null) === commit ? task.state.approved : [];
      const line = await lineOf(task, changesAt(store.recentTasks()));
      const isYours = task.state.kind === 'your-turn';
      const path = pathOf(task, history, line.now);
      const answers = answersOf(task, path);
      const answeredAt = answers.at(-1)?.at ?? 0;
      const summary = said ? { who: work!.who === 'main' ? 'Your terminal' : work!.who, why: said.why, proof: said.proof } : null;
      const landing = landingOf(task.loop);
      const lands = isYours ? landing : null;
      // Each of these asks Git several things, which is slow on Windows. So none waits for another.
      const code = changesOf(task);
      const [{ version, files }, mergesInto, overlaps, site, left, trouble, along, since, tests, found, chosen] = await Promise.all([
        code,
        targetOf(task).catch(() => null),
        overlapsOf(task, code),
        siteOf(task),
        lands ? leftOut(task) : [],
        lands ? mergeTrouble(task, lands).catch(() => null) : null,
        lands ? goesAlong(task, lands).catch(() => []) : [],
        isYours ? sinceOf(task, answers, code, comments) : null,
        isYours ? testsOf(task) : null,
        isYours ? foundIn(task, commit) : [],
        isOpen(task) ? models.all(task) : [],
      ]);
      const asked = questionOf(task);
      const waits = isWaiting(task) && waitsFor(task, store.tasksInPlay(), limits, Date.now()) !== null;
      return {
        ...line,
        commit,
        yourTurn: isYours,
        canRetry: task.state.kind === 'needs-you',
        retryStep: retryStep(task).id,
        changeStep: retryStep(task, true).id,
        asksInTerminal: (!!asked && !asked.asker) || !!stoppedTerminal(task) || neverReady(task, store.tasksInPlay()).length > 0 || task.state.kind === 'needs-you' || (task.state.kind === 'running' && !!task.state.waiting),
        message: isOpen(task) ? viewMessage(task) : null,
        question: asked?.question ?? null,
        ...(asked?.number !== undefined && { questionNumber: asked.number }),
        options: asked?.options ?? [],
        version,
        run: evidence?.run ?? null,
        decisions: judge(task.decisions, evidence, version, task.judged).map((judged) => {
          const look = lookOf(task, judged, evidence?.run, comments, version);
          const seen = looks.get(judged.decision.id);
          const isThis = seen?.proof === look;
          return {
            ...judged,
            look,
            looked: isThis && seen.last > answeredAt,
            same: isThis && seen.first <= answeredAt,
            shows: judged.shows.map((shows) => withPictures(shows, id, evidence!.run)),
          };
        }),
        checks: evidence?.checks ?? [],
        parts: task.parts.map((part) => ({ ...part, ...task.partWork?.[part.id], approved: approved.includes(part.id) })),
        found: found.map((one) => ({ ...one, files: one.files.map(shorten), approved: approved.includes(one.id) })),
        comments,
        files: files.map(shorten),
        since,
        tests,
        times: timesOf(task.loop, history, path, { open: line.open, stopped: task.state.kind === 'needs-you', asking: waitsForAnswer(task) }, Date.now()),
        tokens: tokens.of(id),
        overLimit: (task.state.kind === 'needs-you' && task.state.over) || null,
        overlaps,
        site,
        folder: task.place.folder,
        summary,
        inShort: summaryOf({ task, said: summary, evidence, version, alert: line.alert, now: line.now }),
        advice: viewAdvice(task),
        remarks: task.state.kind === 'remarks' ? { run: task.state.run, list: task.state.list, back: fixStep(task).name } : null,
        mergesInto,
        landing,
        landed: !!task.testedCommit,
        pullRequest: task.pullRequest ?? null,
        isAway: task.state.kind === 'away',
        leftOut: left,
        mergeTrouble: trouble,
        goesAlong: along,
        loop: task.loop.steps,
        models: chosen,
        modelNames: models.list(),
        ...(task.loop.rounds !== undefined && { rounds: roundsOf(task)! }),
        path,
        pausedUntil: waits && task.state.kind === 'paused' && task.state.why === undefined && task.state.until > Date.now() ? task.state.until : null,
        waits,
        swarm: swarmView(task, store.tasksInPlay(), limits, Date.now(), projectOf(task.project).checks.length > 0),
        couldWaitFor: couldWaitFor(task),
      };
    },

    /** The page names what it showed, so a look at something older never counts for something newer. */
    look(id: number, decision: string, look: string): void {
      if (!store.task(id).decisions.some((one) => one.id === decision)) throw new NotAllowed('That decision does not exist');
      store.looks.save(id, decision, look);
    },

    /** Saves your answer, with `forAll` also as a decision of the other attempts of its contest, and the message about it when your chat asked. The page then shows how far that message got. */
    answer(id: number, { question, number, text, forAll = false }: { question: string; number?: number; text: string; forAll?: boolean }): void {
      const task = store.task(id);
      const asked = questionOf(task);
      if (asked?.question !== question || asked.number !== number) throw new NotAllowed('This question was answered already, or there is a newer one. Load the page again');
      // The agent that asked gets it from the driver, and your chat has nothing to do with it.
      if (number !== undefined) {
        const event = { kind: 'answered' as const, question: number, text };
        store.recordAll([{ id, event }, ...(forAll ? rivalsOf(task) : []).map((one) => ({ id: one.id, event: alsoDecided(task, event, one) }))]);
      } else store.recordAndTell(id, { kind: 'decided', text: answerText(text, question), answers: true }, answerWords);
    },

    comment(id: number, decision: string | null, text: string): void {
      const task = store.task(id);
      if (decision !== null && !task.decisions.some((one) => one.id === decision)) throw new NotAllowed('That decision does not exist');
      store.comment(id, decision, text);
    },

    dropComment: store.dropComment,

    /** The last yes for an attempt of a contest picks it, and that ends the others. */
    async approve(id: number, parts: string[], seen: Pick<Review, 'version' | 'commit' | 'goesAlong'>, looked?: string[]): Promise<void> {
      const { task } = yourTurn(id);
      // A yes sends the work on, and a change you wrote on another device would never be sent.
      if (store.comments(id).some(({ sent }) => !sent)) throw new NotAllowed('You wrote a change that is not sent yet. Load the page again');
      const commit = await newestCommit(task);
      const version = await versionOf(task.place.folder);
      if (version !== seen.version || commit !== seen.commit) throw new NotAllowed('The code changed after this page was loaded. Look at the new version first');
      const landing = landingOf(task.loop);
      const along = landing ? await goesAlong(task, landing).catch(() => []) : [];
      if (along.some((line) => !seen.goesAlong.includes(line))) throw new NotAllowed('Other commits of your main branch would go to origin with this work now. Load the page again to see them');
      const unproven = judge(task.decisions, store.evidence(id), version, task.judged)
        .filter(({ verdict, outOfDate }) => outOfDate || isUnproven(verdict))
        .map(({ decision }) => decision.text);
      const found = await foundIn(task, commit);
      // You can have picked another attempt on another page meanwhile.
      yourTurn(id);
      await withRivals(id, () => void store.record(id, { kind: 'approved', parts, ...(looked && { looked }), unproven, found, ...(along.length && { along }), ...(commit && { commit }) }));
    },

    /** Sends every comment that was not sent yet, as one request. */
    askForChanges(id: number): void {
      const { task } = yourTurn(id);
      const waiting = store.comments(id).filter((comment) => !comment.sent);
      if (!waiting.length) throw new NotAllowed('Write a comment first, so Claude knows what to change');
      const why = waiting.map(({ decision, text }) => {
        const about = task.decisions.find((one) => one.id === decision);
        return about ? `About "${about.text}": ${text}` : text;
      });
      store.record(id, { kind: 'changes-requested', why: why.join('\n') });
      store.sendComments(id);
    },

    /** Your choice about what an agent found after your yes. The page names the look it showed, so a newer one is never answered unseen. */
    choose(id: number, run: number, fix: boolean): void {
      const { state } = store.task(id);
      if (state.kind !== 'remarks' || state.run !== run) throw new NotAllowed('This choice was made already. Load the page again');
      store.record(id, fix ? { kind: 'changes-requested', why: state.list.join('\n') } : { kind: 'went-on' });
    },

    /** Null takes your choice back. It counts from the next start of the step. */
    chooseModel(id: number, step: string, model: string | null, order?: Order): void {
      const key = `${id}/${step}`;
      const last = newest.get(key);
      if (order && last?.window === order.window && order.number < last.number) return;
      if (model !== null && !(isModelName(model) && models.list().includes(model))) throw new NotAllowed(`"${model}" is not on the list of models in Settings. Load the page again`);
      store.record(id, { kind: 'model-chosen', step, model });
      if (order) newest.set(key, order);
    },

    /** Until the work begins. Null turns it off. */
    setSwarm(id: number, most: number | null): void {
      const task = store.task(id);
      const { loop, place, placeReady, project } = task;
      const problem = most === null ? null : switchProblem(task, projectOf(project).checks.length > 0);
      if (problem) throw new NotAllowed(`${problem}. Nothing changed.`);
      if (most !== null && swarmNeedsBuilder(loop) && !hasBuilder(placeReady ? place.folder : projectOf(project).folder)) throw new NotAllowed('The agent "builder" is not installed, and it does the work of your chat then. Run "npm run setup" in the folder of lgtm');
      store.record(id, { kind: 'swarm-set', most });
    },

    /** Only for this task, in weighted tokens. Null removes the limit. */
    setTokenLimit: (id: number, limit: number | null): void => void store.record(id, { kind: 'limit-set', limit }),

    /** The page ends a wait only when it would never end by itself. Every other order is decided in the terminal. */
    stopWaiting(id: number, other: number): void {
      const task = store.task(id);
      const first = task.after.find((one) => one === other || shownAs(one) === other);
      if (first === undefined) throw new NotAllowed(`Task ${id} doesn't wait for task ${other}`);
      if (store.task(first).state.kind !== 'abandoned') {
        throw new NotAllowed(`Task ${other} was not abandoned, so the page keeps this link. To remove it anyway, run lgtm unlink ${id} --after ${other}`);
      }
      store.recordAll([task, ...rivalsOf(task)].map((one) => ({ id: one.id, event: { kind: 'unlinked', after: [first] } })));
    },

    retry(id: number, why: string): void {
      store.record(id, tryAgain(store.task(id), why));
    },
  };
  return reviews;
}

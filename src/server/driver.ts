import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { readQuestions, readResult, withFiles } from '../core/answer.ts';
import { brief, filesRule, judgeBrief, type Known, minuteOf } from '../core/brief.ts';
import { isUndecided } from '../core/contest.ts';
import { HELP, LADDER } from '../core/help.ts';
import { NeedsWork, NeedsYou } from '../core/landing.ts';
import { isBeforeYou, isCheckedNext, isMaker, isPlanner, judgesRound, landingOf, LGTM, looksAfterYou, MAIN, workStep, YOU } from '../core/loop.ts';
import { answersFor, reminderWords, stepWords } from '../core/message.ts';
import { givenModel, readModels, riskOfPlan } from '../core/models.ts';
import { readNotDone } from '../core/not-done.ts';
import { databaseParts, leftOutOf } from '../core/parts.ts';
import { type Evidence, whatFailed } from '../core/proof.ts';
import { failedWords, missing } from '../core/rounds.ts';
import { criteriaIn, notMet, readRulings, RULING_FORMS } from '../core/rulings.ts';
import { readShows } from '../core/shows.ts';
import { neverSplit, plannedIn } from '../core/split.ts';
import type { TestChange } from '../core/test-list.ts';
import { isWaiting, type Limits, waitsFor, waitsForTasks, waitsToGoOn } from '../core/schedule.ts';
import { branchOf } from '../core/place.ts';
import { isWhole, laneOf, nextToJoin, teamAtWork } from '../core/swarm.ts';
import { asksOf, isOpen, lanesOf, mayAskForNames, type MateEvent, type PullRequest, RETRY_AFTER_MS, stepOf, type Task, type TaskEvent, waitsForAnswer } from '../core/task.ts';
import { type Look, watchNext } from '../core/watch.ts';
import { namedFiles } from '../folders/copy.ts';
import type { Together } from '../folders/merge.ts';
import { type Agent, AgentGone, agentTitle, type Chat, type Host, NotTrusted, type Session } from '../host/host.ts';
import { isTooFull, limitEnds, TOO_FULL } from '../host/usage-limit.ts';
import type { Store } from '../store/store.ts';
import { answerOf } from './errand.ts';
import type { FactsOf } from './facts.ts';
import type { Landed, Landings, Tell } from './landings.ts';
import type { StepModels } from './models.ts';
import type { Post } from './post.ts';
import { onceEach } from './same-chat.ts';
import { createSwarms, type SwarmFolders } from './swarm.ts';
import type { TokenCounter } from './tokens.ts';

/** The approved work on top of the newest target, with what the checks said about both together. */
export type TestedTogether = Exclude<Together, { state: 'ready' }> | { state: 'tested'; into: string; commit: string; evidence: Evidence };

type Options = {
  store: Store;
  host: Host;
  post: Pick<Post, 'put'>;
  /** The Claude chats that run on this computer, also those in Orca. */
  chats: () => Promise<Chat[]>;
  limits: Limits;
  /** Lets tasks out of the queue where there is room. */
  letIn: () => Promise<void>;
  makePlace: (task: Task) => Promise<void>;
  check: (task: Task, run: number, signal: AbortSignal) => Promise<Evidence>;
  testTogether: (task: Task, commit: string, run: number, signal: AbortSignal) => Promise<TestedTogether>;
  /** Brings the tested work to its target, or on its way there. */
  merge: (task: Task, tested: string, isWanted: () => boolean, tell: Tell) => Promise<Landed>;
  /** For work that waits at origin. */
  origin: Pick<Landings, 'look' | 'mergeThere' | 'follow' | 'leave'>;
  versionOf: (folder: string) => Promise<string>;
  commitOf: (folder: string) => Promise<string>;
  /** Where the task's own changes start by now. */
  baseOf: (folder: string, base: string, task: Task) => Promise<string>;
  knownFor: (task: Task) => Known;
  /** The files that a merge of the task's branch would leave out. */
  leftOut: (task: Task) => Promise<string[]>;
  /** Which tests are gone or skipped since the task began, or null when nobody can say. */
  testsOf: (task: Task) => Promise<TestChange | null>;
  models: Pick<StepModels, 'of' | 'list'>;
  /** Where the pictures and logs of a run of the checks are. */
  proofOf: (task: Task, run: number) => string;
  /** Whether Claude finds this agent when it starts in this folder. */
  isInstalled: (agent: string, folder: string) => boolean;
  /** What of a failure can be looked up outside. */
  factsOf: FactsOf;
  /** Says when a task used more tokens than it may. */
  tokens: Pick<TokenCounter, 'over' | 'limitOf'>;
  /** What the agents of a swarm need from Git. */
  swarm: SwarmFolders;
};

const WATCH_EVERY_MS = 30_000;
/** An agent that ended its turn without a word gets the usual reminder after this. You may be writing to it in its terminal. */
const SILENT_MS = 5 * 60_000;
/** About five minutes. A network that is gone for a moment needs nobody. */
const MISSES_BEFORE_YOU = 10;
/** After this many a fresh agent gets your answer. */
const TRIES_TO_TELL = 5;

const MOST_NAMED = 30;
const NOTHING_TO_JUDGE = 'No criterion is left to judge';

const AGAIN = 'Send the whole result again, and not in a quote or a code block. Start with "LGTM: passed - why" or "LGTM: failed - why".';

/** Short lines for the history. The whole output is in the log. */
const checkLines = ({ checks, shows }: Evidence) => [
  ...checks.map(({ name, ok, seconds, tests, end, kept }) => {
    const count = tests ? `, ${tests.passed} tests passed and ${tests.failed} failed` : '';
    if (kept) {
      return `${name} was not run again, because the files are the same as in the Check step. Kept from ${minuteOf(kept.at)}: it passed in ${Math.round(seconds)} s${count}`;
    }
    return `${name} ${ok ? 'passed' : 'failed'} in ${Math.round(seconds)} s${count}${ok ? '' : `:\n${end}`}`;
  }),
  ...shows.filter(({ result }) => result !== 'passed').map(({ what, note }) => `${what}: ${note}`),
];

function resultOf(evidence: Evidence): { kind: 'passed' | 'failed'; why: string } {
  const failed = whatFailed(evidence);
  return { kind: failed ? 'failed' : 'passed', why: failed ?? (evidence.checks.length ? 'All checks passed' : 'The project file lists no checks') };
}

function lookOf({ state, since, said }: Pick<Session, 'state' | 'since' | 'said'>, helpersWork: boolean): Look {
  if (state === 'working' || state === 'waiting' || helpersWork) return { state: 'busy' };
  return { state: 'quiet', since, limit: limitEnds(said, Date.now()) !== null };
}

/** What can be seen of the chat of a task, or null when nobody can say. Orca tells more about the chats in its own terminals, so its word counts first. */
function lookAt({ chat }: Task, inOrca: Session[] | null, running: Chat[] | null): Look | null {
  if (!chat) return null;
  const here = running?.find(({ pid }) => pid === chat.pid);
  const mine = here?.id === chat.id ? here : running && onceEach(running).find(({ id }) => id === chat.id);
  const isCleared = here && !mine;
  if (running && !mine && !isCleared) return { state: 'closed' };
  // Opened again somewhere else, so its old terminal says nothing about it.
  const isMoved = mine && mine !== here;
  if (chat.terminal && !inOrca && !isMoved) return null;
  const session = !isMoved && chat.terminal && inOrca?.find(({ terminal }) => terminal === chat.terminal);
  // Orca lists a helper only while it works.
  if (session) return lookOf(session, session.helperIds.length > 0);
  // The process runs another chat, so this one does nothing any more.
  if (isCleared) return { state: 'quiet', since: 0, limit: false };
  return mine ? lookOf(mine, mine.helpers.some(({ state }) => state === 'working')) : null;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Moves every open task on by one step at a time. It keeps nothing itself, so a new server continues from the store. */
export function createDriver({ store, host, post, chats, limits, letIn, makePlace, check, testTogether, merge, origin, versionOf, commitOf, baseOf, knownFor, leftOut, testsOf, models, proofOf, isInstalled, factsOf, tokens, swarm: folders }: Options) {
  const busy = new Set<number>();
  const reminded = new Set<string>();
  /** The runs of a judge whose files were others at the last look. */
  const changed = new Set<string>();
  /** The plans whose planner lgtm asked for the files of the parts, by task and run. They stand, whatever comes after that. */
  const plans = new Map<string, string>();
  /** Since when an agent has ended its turn and said nothing. */
  const silent = new Map<string, number>();
  /** The agents that get your answers at this moment, by task and run. */
  const telling = new Set<string>();
  /** Agents that could not be told your answer yet, by task and run. */
  const untold = new Map<string, { times: number; at: number }>();
  /** When lgtm last read the words of an agent that waits for your answer. */
  const readAt = new Map<string, number>();
  const checking = new Map<number, AbortController>();
  /** The tasks whose work arrives from origin at this moment. */
  const arriving = new Set<number>();
  let lastChecks: Promise<unknown> = Promise.resolve();
  let watchedAt = 0;
  /** What lgtm remembers of its looks at origin, by task and run. A new server simply looks again. */
  const away = new Map<string, { at: number; busy: boolean; misses: number; green: boolean; closed: boolean }>();

  /** One set of checks at a time, because two test runs together slow the PC down and disturb each other. */
  function takeTurn(work: () => Promise<void>): Promise<void> {
    const turn = lastChecks.then(work);
    lastChecks = turn.catch(() => {});
    return turn;
  }

  type Ended = Extract<TaskEvent, { kind: 'passed' | 'failed' | 'broke' | 'misnamed' | 'sent-away' | 'overtaken' }>;

  async function runChecks(task: Task, run: number, signal: AbortSignal): Promise<Ended> {
    if (task.base) {
      const base = await baseOf(task.place.folder, task.base, task);
      if (base !== task.base) store.setBase(task.id, base);
    }
    const before = store.lastEvidenceIn(task.project)?.checks.map(({ command }) => command);
    const commit = await commitOf(task.place.folder);
    const seen = { ...(await check(task, run, signal)), commit, ...(task.base && { base: store.task(task.id).base! }) };
    const evidence = before
      ? { ...seen, checks: seen.checks.map((one) => (before.includes(one.command) ? one : { ...one, isNew: true })) }
      : seen;
    store.saveEvidence(task.id, evidence);
    const result = resultOf(evidence);
    const misnamed = evidence.shows.filter((shows) => shows.misnamed);
    if (result.kind === 'passed' && misnamed.length && mayAskForNames(task)) {
      return { kind: 'misnamed', run, why: misnamed.map(({ what, note }) => `${what}: ${note}`).join('\n'), proof: [] };
    }
    if (!judgesRound(task.loop, task.step)) return { ...result, run, proof: checkLines(evidence) };
    // In a loop nobody looks at a claim, so each decision needs its proof now. You may have decided more meanwhile.
    const failures = missing(store.task(task.id).decisions, evidence);
    if (!failures.length) return { kind: 'passed', run, why: `${result.why}, and every decision that lgtm can check is shown`, proof: checkLines(evidence) };
    return { kind: 'failed', run, why: `Failed: ${failedWords(failures, MOST_NAMED)}`, proof: checkLines(evidence), failures, ...(!factsOf(task, evidence).failure && { nothingToLookUp: true as const }), ...(await roundEnded(task)), commit };
  }

  /** What a loop can ask for only when its agent is there, and the newest commit of the round that failed. */
  async function roundEnded({ place: { folder } }: Task) {
    const notInstalled = LADDER.filter((rung) => !isInstalled(HELP[rung].agent, folder));
    return { commit: await commitOf(folder), ...(notInstalled.length && { notInstalled }) };
  }

  /** What keeps the goal of a loop from being reached although its code review passed: another version than the checks saw, a criterion that is not met, or a newer decision. */
  async function stillMissing({ id, place }: Task) {
    const evidence = store.evidence(id);
    const version = await versionOf(place.folder);
    const { decisions, judged } = store.task(id);
    const all = [...(evidence ? missing(decisions, evidence, version) : []), ...notMet(decisions, judged, version)];
    // One change of the files is one failure, whoever looked at the older ones.
    return all.filter((one, i) => one.kind !== 'folder' || all.findIndex(({ kind }) => kind === 'folder') === i);
  }

  /** Its evidence goes into the history only. The page shows the one you approved. */
  async function runTogether(task: Task, run: number, signal: AbortSignal): Promise<Ended> {
    const branch = branchOf(task.id);
    if (!task.approvedCommit) return { kind: 'passed', run, why: `There is no branch ${branch}, so there is nothing to merge`, proof: [] };
    const seen = await testTogether(task, task.approvedCommit, run, signal);
    const { into } = seen;
    if (seen.state === 'nothing') return { kind: 'passed', run, why: `${into} has this work already`, proof: [] };
    if (seen.state === 'clash') {
      return { kind: 'failed', run, why: `This work and ${into} change the same lines in ${seen.files.join(', ')}. Merge ${into} into ${branch}, solve it there and commit`, proof: [] };
    }
    const { kind, why } = resultOf(seen.evidence);
    const proof = checkLines(seen.evidence);
    const kept = seen.evidence.checks.filter((check) => check.kept).map(({ name }) => name);
    const notRun = kept.length ? `. Not run again, because the files are the same as in the Check step: ${kept.join(', ')}` : '';
    return kind === 'passed'
      ? { kind, run, why: `${why}, together with the newest ${into}${notRun}`, proof, testedCommit: seen.commit }
      : { kind, run, why: `${why}. It passed alone, and fails together with the newest ${into}. Merge ${into} into ${branch}, solve it there and commit`, proof };
  }

  /** You can abandon a task or send it back while its work is on the way. Then the page must not hide what went out. */
  function tellLate(id: number, run: number, why: string, pullRequest?: PullRequest): void {
    store.record(id, { kind: 'went-out', run, why, ...(pullRequest && { pullRequest }) });
  }

  async function runMerge(task: Task, run: number): Promise<Ended | null> {
    const ended = (kind: 'passed' | 'failed', why: string) => ({ kind, run, why, proof: [] });
    if (!task.testedCommit) return ended('passed', 'There was nothing to merge');
    const isWanted = () => {
      const { state } = store.task(task.id);
      return state.kind === 'running' && state.run === run;
    };
    const merged = await merge(task, task.testedCommit, isWanted, (kind) => void store.record(task.id, { kind, run }));
    switch (merged.state) {
      case 'merged': {
        if (landingOf(task.loop)?.kind !== 'push') return ended('passed', `The work is in ${merged.into} on this computer. lgtm did not push it`);
        const here = merged.kept === undefined ? `${merged.into} on this computer has it too` : `${merged.into} on this computer stays as it was, because ${merged.kept}`;
        return ended('passed', `The work is in ${merged.into} at origin. ${here}`);
      }
      case 'opened':
        return { ...ended('passed', `Pull request #${merged.pullRequest.number} is open on GitHub`), pullRequest: merged.pullRequest };
      case 'away': {
        const { state: _, ...sent } = merged;
        return { kind: 'sent-away', run, ...sent };
      }
      case 'stopped':
        if (merged.did) tellLate(task.id, run, merged.did);
        return null;
      case 'moved':
        return { kind: 'overtaken', run, why: `${merged.into} got other commits after the test, so lgtm tests again first` };
      case 'in the way':
        return { kind: 'broke', stop: true, run, why: `${merged.folder} has unsaved work in ${merged.files.join(', ')}, and the merge would overwrite it. Commit it or undo it, and then try again`, proof: [] };
      default:
        return merged satisfies never;
    }
  }

  /** Does a step that is lgtm's own. */
  async function doOwnStep(id: number): Promise<void> {
    // The task may have changed while other checks ran.
    let task = store.task(id);
    if (!isOpen(task) || stepOf(task).who !== LGTM) return;
    if (task.state.kind !== 'running') {
      if (waitsFor(task, store.tasksInPlay(), limits, Date.now())) return;
      task = store.record(id, { kind: 'started' });
    }
    if (task.state.kind !== 'running') return;
    const { run } = task.state;
    const stopper = new AbortController();
    checking.set(id, stopper);
    try {
      const { does } = stepOf(task);
      const work = does === 'merge' ? runMerge(task, run) : does === 'test-together' ? runTogether(task, run, stopper.signal) : runChecks(task, run, stopper.signal);
      const ended = await work;
      if (!ended) return;
      const { state } = store.record(id, ended);
      if (state.kind === 'abandoned' && does === 'merge' && task.testedCommit) {
        if (ended.kind === 'passed') tellLate(id, run, ended.why, ended.pullRequest);
        if (ended.kind === 'sent-away') tellLate(id, run, ended.did, ended.pullRequest);
      }
    } catch (error) {
      if (stopper.signal.aborted) return;
      if (error instanceof NeedsWork) store.record(id, { kind: 'failed', run, why: error.message, proof: [], change: true });
      else store.record(id, { kind: 'broke', run, why: message(error), proof: [], ...(error instanceof NeedsYou && { stop: true }) });
    } finally {
      checking.delete(id);
    }
    // Still in the same turn. Another merge in between would make this test one about an older target.
    const now = store.task(id);
    if (now.state.kind === 'ready' && stepOf(now).does === 'merge') await doOwnStep(id);
  }

  /** The newest state of the same view. Null when this agent of a swarm has nothing to do any more. */
  const read = ({ id, mate }: Task): Task | null => (mate === undefined ? store.task(id) : (laneOf(store.task(id), mate) ?? null));
  /** Saves what happened to the agent of this view. */
  function save(task: Task, event: MateEvent): Task | null {
    if (task.mate === undefined) return store.record(task.id, event);
    store.record(task.id, { kind: 'mate', mate: task.mate, event });
    return read(task);
  }
  const isStill = (task: Task | null, run: number): task is Task => task?.state.kind === 'running' && task.state.run === run;
  const heard = ({ id, mate }: Task, waiting = false) => store.heard(id, waiting, Date.now(), mate);

  async function launch(task: Task, run: number): Promise<void> {
    const { who, name, does } = stepOf(task);
    const { folder } = task.place;
    // You took the last criterion away while this step waited.
    if (does === 'judge' && !criteriaIn(task.decisions).length) return void store.record(task.id, { kind: 'passed', run, why: NOTHING_TO_JUDGE, proof: [] });
    const version = await versionOf(folder);
    const known = knownFor(task);
    // A step that began before lgtm knew models has none.
    const model = givenModel((task.state.kind === 'running' && task.state.model) || (await models.of(task.id)));
    const tests = judgesRound(task.loop, task.step) && !does ? await testsOf(task).catch(() => null) : null;
    const evidence = store.evidence(task.id);
    const text = does === 'judge' ? judgeBrief(task, evidence, (file) => join(proofOf(task, evidence!.run), file)) : brief(task, store.history(task.id), known, models.list(), tests);
    const agent = await host.startAgent({ role: who, folder, title: agentTitle(task.id, task.mate === undefined ? name : `${name} ${task.mate}`), text, ...(model && { model }) });
    // The task may have been abandoned while the agent was starting.
    if (!isStill(save(task, { kind: 'launched', run, agent, version }), run)) return host.stopAgent(agent);
    if (does !== 'judge') store.lessons.given({ task: task.id, run, step: task.step }, known.lessons);
    heard(task);
  }

  /** The history says it with the result. */
  async function keepModel(task: Task, run: number, agent: Agent): Promise<void> {
    const ran = await host.readModel(agent).catch(() => null);
    if (ran) save(task, { kind: 'ran', run, model: ran });
  }

  /** The files can change and change back while an agent judges them. Then the run keeps both versions, and its verdict fits no files any more. Once is not enough, because a tool can write a file for a moment. */
  async function watchJudged(task: Task, run: number, agent: Agent): Promise<void> {
    const key = `${task.id}/${run}/files`;
    if (Date.now() - (readAt.get(key) ?? 0) < WATCH_EVERY_MS) return;
    readAt.set(key, Date.now());
    const now = await versionOf(task.place.folder).catch(() => null);
    const began = task.state.kind === 'running' ? task.state.version : undefined;
    if (now === null || began === undefined) return;
    if (now === began) return void changed.delete(key);
    if (!changed.has(key)) return void changed.add(key);
    if (began === store.evidence(task.id)?.version) store.record(task.id, { kind: 'launched', run, agent, version: `${began} to ${now}` });
  }

  /** Only the lines about the criteria count. Whatever else the agent says, also "passed", changes nothing. */
  async function finishJudge(task: Task, run: number, agent: Agent, text: string): Promise<void> {
    const until = limitEnds(text, Date.now());
    const { rulings, found, problems } = readRulings(text, store.task(task.id).decisions);
    // You took the last criterion away from it while it looked.
    const isIdle = !rulings.length;
    const tooFull = isTooFull(text);
    const key = `${task.id}/${run}/rulings`;
    if (until === null && problems.length && !tooFull && !reminded.has(key)) {
      reminded.add(key);
      return host.tellAgent(agent, `${problems.join('\n')}\nSend all lines again, one for each criterion, and not in a quote or a code block, in these forms:\n${RULING_FORMS.join('\n')}`);
    }
    reminded.delete(key);
    readAt.delete(`${task.id}/${run}/files`);
    changed.delete(`${task.id}/${run}/files`);
    await keepModel(task, run, agent);
    if (until !== null) store.record(task.id, { kind: 'limit-hit', run, until });
    // An error of Claude has no such line either, so a fresh agent gets one more try before it costs a round.
    else if (tooFull || !text || (!found && !isIdle && task.state.kind === 'running' && !task.state.again)) store.record(task.id, { kind: 'broke', run, why: tooFull ? `${stepOf(task).who}: ${TOO_FULL}` : `${stepOf(task).who} judged no criterion`, proof: [text] });
    else {
      const { state } = store.task(task.id);
      const version = (state.kind === 'running' && state.version) || (await versionOf(task.place.folder));
      store.record(task.id, { kind: 'judged', run, version, rulings });
      const failures = await stillMissing(task);
      if (failures.length) store.record(task.id, { kind: 'failed', run, why: `Failed: ${failedWords(failures, MOST_NAMED)}`, proof: [text], failures, ...(await roundEnded(task)) });
      else store.record(task.id, { kind: 'passed', run, why: isIdle ? NOTHING_TO_JUDGE : `An agent found ${rulings.length === 1 ? 'the criterion' : `all ${rulings.length} criteria`} met`, proof: [text] });
    }
    await host.stopAgent(agent).catch(() => {});
  }

  async function finish(task: Task, run: number, agent: Agent, said: string): Promise<void> {
    if (stepOf(task).does === 'judge') return finishJudge(task, run, agent, said);
    const plan = plans.get(`${task.id}/${run}`);
    const text = plan === undefined ? said : withFiles(plan, said);
    const until = limitEnds(text, Date.now());
    const questions = until === null ? questionsIn(task, text) : [];
    if (questions.length) return void save(task, { kind: 'agent-asked', run, questions });
    const result = readResult(text, models.list());
    const tooFull = isTooFull(text);
    const isWork = workStep(task.loop)?.id === task.step;
    const checked = isCheckedNext(task.loop, task.step);
    const { shows, problems } = checked && result ? readShows(result.shows, task.decisions) : { shows: [], problems: [] };
    // After your yes nobody reads the message before the merge, so lgtm never guesses that it says nothing important.
    const last = result?.passed && looksAfterYou(task.loop, task.step) ? result.fixFirst : { list: [], unread: false, more: false };
    // A file that it names as not done stays out on purpose.
    const files = until === null && result?.passed && isWork && (landingOf(task.loop) || teamAtWork(task))
      ? (await leftOut(task).catch(() => [])).filter((file) => !result.notDone.some((line) => line.includes(file))) : [];

    const branch = task.place.kind === 'copy' ? task.place.branch : branchOf(task.id);
    const isEmpty = until === null && !!result?.passed && task.mate !== undefined && (await commitOf(task.place.folder)) === task.base;

    // You can turn the swarm on while the planner works, and then nobody told it about these lines.
    const now = store.task(task.id);
    const missingFiles = result?.passed && !result.files.length ? filesRule(now, true) : '';
    const asksFiles = missingFiles && neverSplit(now.parts.length ? now.parts : result!.parts, folders.hasChecks(now), result!, now.parts.length > 0) === null;

    // Each thing is asked for once in a step. The first one that is missing goes first.
    const reminders: [about: string, words: string | false][] = [
      ['result', !result && !tooFull && `Your last message has no LGTM line. ${isMaker(task.loop, task.step) ? 'When you need the user, start with "LGTM: asks - the question". Otherwise: ' : ''}${AGAIN}`],
      ['shows', !!result?.passed && problems.length > 0 && `${problems.join('\n')}\n${AGAIN}`],
      ['first', last.unread && `lgtm could not read what you would fix first. Write "FIX FIRST: file and line, what goes wrong, and when" once for each, on a line of its own directly after the LGTM line. When there is nothing, leave those words out. ${AGAIN}`],
      ['files', asksFiles && `Your plan stands, so don't repeat it and keep its parts as they are. It only does not say which files each part changes.\n${missingFiles}\nSend only these FILES and SHARES lines, and not in a quote or a code block. When you can't say them, say only that.`],
      ['work', isEmpty && !files.length && `${branch} has no commit of yours, so nothing of your work is in the result. Commit it there. When there was nothing to do, say so, in a line "NOT DONE: what, and why". ${AGAIN}`],
      ['commit', files.length > 0 && `These files are in no commit on ${branch}, so they are not in the result: ${namedFiles(files)}. Commit what belongs to this task. Name each file that stays out, in a line "NOT DONE: the file, and why". ${AGAIN}`],
    ];
    const keyOf = (about: string) => `${task.id}/${run}/${about}`;
    for (const [about, words] of until === null ? reminders : []) {
      if (!words || reminded.has(keyOf(about))) continue;
      reminded.add(keyOf(about));
      if (about === 'files') plans.set(`${task.id}/${run}`, text);
      return host.tellAgent(agent, words);
    }

    const remarks = last.list.length ? [...last.list, ...(last.more ? ['There may be more. Press the row of steps to read its message.'] : [])]
      : last.unread ? ['It would fix something first, but lgtm could not read what. Press the row of steps to read its message.'] : [];

    await keepModel(task, run, agent);
    if (until !== null) save(task, { kind: 'limit-hit', run, until });
    else if (!result) save(task, { kind: 'broke', run, why: tooFull ? `${stepOf(task).who}: ${TOO_FULL}` : `${stepOf(task).who} gave no result`, proof: [text] });
    else if (isWork && teamAtWork(task)) await swarms.finish(task, run, result, shows, text);
    else {
      const { parts, unread, unclear } = result;
      const mayAdd = result.passed && isBeforeYou(task.loop, task.step);
      const setsParts = mayAdd && (parts.length > 0 || unread.length > 0) && !task.parts.length;
      if (setsParts) store.record(task.id, { kind: 'parts-set', parts, leftOut: leftOutOf({ unread, unclear }) });
      // The parts that you gave stay, and these stop the attempt.
      const known = store.task(task.id);
      const added = mayAdd && isUndecided(known) && known.databaseSince === undefined ? databaseParts(result) : [];
      if (added.length) store.record(task.id, { kind: 'parts-set', parts: [...known.parts, ...added.map((part, i) => ({ ...part, id: `p${known.parts.length + i + 1}`, ...(!setsParts && { later: true as const }) }))] });
      if (result.passed && isPlanner(task.loop, task.step)) {
        const read = readModels(result.models, task.loop, models.list());
        // The parts of a later plan count only for the models, and so do its lines that lgtm can't read.
        const lost = setsParts || !result.models.length ? [] : leftOutOf({ unread, unclear: [] });
        store.record(task.id, { kind: 'models-planned', models: read.models, leftOut: [...read.leftOut, ...lost], risk: riskOfPlan(result) });
        store.record(task.id, { kind: 'files-planned', planned: plannedIn(result, store.task(task.id).parts, !setsParts) });
      }
      if (checked) store.record(task.id, { kind: 'shows-set', shows });
      const before = task.state.kind === 'running' ? task.state.version : undefined;
      const touched = !checked && before !== undefined && before !== (await versionOf(task.place.folder));
      const why = touched ? `${result.why} (Files in the folder changed while ${stepOf(task).who} worked)` : result.why;
      const outcome = { run, why, proof: [text] };
      const isJudge = judgesRound(task.loop, task.step);
      const failures = isJudge && result.passed ? await stillMissing(task) : [];
      if (!result.passed) store.record(task.id, { kind: 'failed', ...outcome, ...(isJudge && (await roundEnded(task))) });
      else if (failures.length) store.record(task.id, { kind: 'failed', run, why: `It found no fault, but the goal is not reached: ${failedWords(failures, MOST_NAMED)}`, proof: [text], failures, ...(await roundEnded(task)) });
      else if (remarks.length) store.record(task.id, { kind: 'remarked', ...outcome, list: remarks });
      else store.record(task.id, { kind: 'passed', ...outcome, ...(isWork && { notDone: readNotDone(result.notDone, task.parts) }) });
    }
    // Only now, because all of this is done again when something in it fails.
    for (const [about] of reminders) reminded.delete(keyOf(about));
    plans.delete(`${task.id}/${run}`);
    await host.stopAgent(agent).catch(() => {});
  }

  /** What the agent of this step asks you. Only one that makes the work may ask. */
  const questionsIn = (task: Pick<Task, 'loop' | 'step'>, text: string) => (isMaker(task.loop, task.step) ? readQuestions(text) : []);

  /** You may have answered in the terminal of the agent, and then it goes on without lgtm. So lgtm reads now and then what it said last. */
  async function readAhead(before: Task, run: number, agent: Agent): Promise<void> {
    const key = `${before.id}/${run}`;
    if (Date.now() - (readAt.get(key) ?? 0) < WATCH_EVERY_MS) return;
    readAt.set(key, Date.now());
    const seen = await host.look(agent);
    // It can write a line that looks like a result in the middle of its work.
    if (seen === 'working' || seen === 'waiting') return;
    const text = await host.readAnswer(agent);
    const task = read(before);
    // You may have answered here meanwhile, and then the agent hears that first.
    if (text === null || !task || !waitsForAnswer(task)) return;
    const questions = questionsIn(before, text);
    if (questions.length) return void save(task, { kind: 'agent-asked', run, questions });
    if (readResult(text) === null) return;
    readAt.delete(key);
    const after = save(task, { kind: 'went-ahead', run });
    // What you said before that comes first, because the result may not fit it.
    if (after && !asksOf(after)) await finish(after, run, agent, text);
  }

  /** Gives the agent your answers, and then it goes on in the same run. One that can't hear them is replaced by a fresh one, which finds them among the decisions. */
  async function goOn(task: Task, run: number, agent: Agent): Promise<void> {
    const key = `${task.id}/${run}`;
    const missed = untold.get(key);
    if (missed && Date.now() - missed.at < RETRY_AFTER_MS) return;
    readAt.delete(key);
    if (waitsToGoOn(store.tasksInPlay(), limits, telling.size)) return;
    telling.add(key);
    try {
      // lgtm can stop after it told the agent and before it saved that. Telling it now would cut its work off, so that waits for the end of its turn.
      // Then it can hear an answer twice, which costs one short turn and changes nothing.
      const seen = await host.look(agent);
      // Claude can end the process of an agent after it asked the next thing. That question still counts.
      const last = seen === 'gone' ? await host.readAnswer(agent).catch(() => null) : await host.readAnswer(agent);
      if ((seen === 'working' || seen === 'waiting') && last === null) return heard(task, seen === 'waiting');
      // It can have heard you already and ask the next thing. Telling it now would make it forget that question.
      const questions = last === null ? [] : questionsIn(task, last);
      const asked = questions.length ? save(task, { kind: 'agent-asked', run, questions }) : null;
      if (asked && waitsForAnswer(asked)) return;
      // You can decide more while it is told.
      for (;;) {
        const now = read(task);
        // Abandoned meanwhile, and telling it can have started it again.
        if (!isStill(now, run)) return await host.stopAgent(agent).catch(() => {});
        const words = asksOf(now)?.heard ?? [];
        if (!words.length) return void untold.delete(key);
        await host.tellAgent(agent, answersFor(words));
        save(task, { kind: 'given', run, heard: words.length });
      }
    } catch (error) {
      const times = (missed?.times ?? 0) + 1;
      // One command of Claude can fail for a moment, and a fresh agent would not know the conversation.
      const now = read(task);
      if (now && asksOf(now) && !(error instanceof AgentGone) && times < TRIES_TO_TELL) return void untold.set(key, { times, at: Date.now() });
      untold.delete(key);
      await keepModel(task, run, agent);
      const { who } = stepOf(task);
      save(task, { kind: 'broke', run, why: `${who} could not get your answer, so a new one begins. ${message(error)}`, proof: [] });
      await host.stopAgent(agent).catch(() => {});
    } finally {
      telling.delete(key);
    }
  }

  async function follow(task: Task, run: number, agent: Agent): Promise<void> {
    const state = await host.look(agent);
    if (state === 'gone') {
      // Claude can end the process of an agent that asked something. Its question still counts.
      const last = isMaker(task.loop, task.step) ? await host.readAnswer(agent).catch(() => null) : null;
      if (last && questionsIn(task, last).length) return finish(task, run, agent, last);
      if (plans.has(`${task.id}/${run}`)) return finish(task, run, agent, (await host.readAnswer(agent).catch(() => null)) ?? '');
      await keepModel(task, run, agent);
      save(task, { kind: 'broke', run, why: `${stepOf(task).who} stopped before it was finished`, proof: [] });
      await host.stopAgent(agent).catch(() => {});
      return;
    }
    heard(task, state === 'waiting');
    if (stepOf(task).does === 'judge') await watchJudged(task, run, agent);
    const plan = plans.get(`${task.id}/${run}`);
    const isWhole = (text: string) => stepOf(task).does === 'judge' ? !readRulings(text, store.task(task.id).decisions).problems.length
      : readResult(text) !== null || questionsIn(task, text).length > 0 || (plan !== undefined && withFiles(plan, text) !== plan);
    const answer = await answerOf(host, agent, state, isWhole);
    const key = `${task.id}/${run}`;
    if (answer === null && state === 'idle') {
      const since = silent.get(key) ?? Date.now();
      silent.set(key, since);
      if (Date.now() - since < SILENT_MS) return;
    } else if (answer === null) return void silent.delete(key);
    silent.delete(key);
    await finish(task, run, agent, answer ?? '');
  }

  /** A task that stopped only for its limit goes on when you change that in Settings, or says the new one. */
  async function lookAtLimit({ id }: Task): Promise<void> {
    const over = await tokens.over(id);
    const now = store.task(id);
    // You may have answered meanwhile.
    if (now.state.kind !== 'needs-you' || !now.state.over) return;
    store.record(id, over ? { kind: 'over-limit', ...over } : { kind: 'limit-lifted', limit: tokens.limitOf(now) });
  }

  async function moveOn(task: Task): Promise<void> {
    const { state } = task;
    if (state.kind === 'needs-you' && state.over && tokens.limitOf(task) !== state.over.limit) return lookAtLimit(task);
    if (stepOf(task).who === LGTM && task.placeReady && (isWaiting(task) || state.kind === 'running')) {
      return takeTurn(() => doOwnStep(task.id));
    }
    if (state.kind === 'ready' && !task.placeReady) {
      // A copy made later has what was merged meanwhile.
      if (waitsForTasks(task, store.tasksInPlay())) return;
      try {
        await makePlace(task);
        store.record(task.id, { kind: 'place-ready' });
      } catch (error) {
        store.record(task.id, { kind: 'place-failed', why: message(error) });
      }
      return;
    }

    if (state.kind === 'ready' || state.kind === 'paused') {
      if (stepOf(task).who === YOU) return;
      const team = state.kind === 'ready' ? teamAtWork(task) : undefined;
      if (team && isWhole(team)) return swarms.end(task);
      const next = team && nextToJoin(team);
      if (next) return swarms.joinNext(task, next);
      if (waitsFor(task, store.tasksInPlay(), limits, Date.now())) return;
      const over = await tokens.over(task.id);
      // Another task may have taken the room meanwhile, or you ended this one.
      const isStillNext = () => {
        const now = store.task(task.id);
        return now.step === task.step && isWaiting(now) && !waitsFor(now, store.tasksInPlay(), limits, Date.now());
      };
      if (!isStillNext()) return;
      if (over) return void store.record(task.id, { kind: 'over-limit', ...over });
      if (!task.base) store.setBase(task.id, await commitOf(task.place.folder));
      // The work is about to begin, so now it is decided how many agents do it.
      if (swarms.isUndecided(store.task(task.id))) return swarms.decide(task.id);
      if (stepOf(task).who === MAIN) return moveOn(store.recordAndTell(task.id, { kind: 'started' }, stepWords));
      const model = await models.of(task.id);
      if (!isStillNext()) return;
      return moveOn(store.record(task.id, { kind: 'started', model }));
    }

    if (state.kind === 'running') return moveAgent(task, state);
  }

  /** The agent of a step, or another one of its swarm. */
  async function moveAgent(task: Task, state: Extract<Task['state'], { kind: 'running' }>): Promise<void> {
    if (waitsForAnswer(task) && state.agent) return readAhead(task, state.run, state.agent);
    if (state.asks) return goOn(task, state.run, state.agent);
    if (state.agent) return follow(task, state.run, state.agent);
    if (state.given) return;
    if (stepOf(task).who === MAIN) {
      // The post does the rest. A step that began before 29 December 2026 has no message yet.
      if (!task.message) post.put(task.id, stepWords(task));
      return;
    }
    try {
      await launch(task, state.run);
    } catch (error) {
      save(task, { kind: 'broke', run: state.run, why: message(error), proof: [], ...(error instanceof NotTrusted && { stop: true }) });
    }
  }

  const swarms = createSwarms({ store, host, limits, folders, models, tokens, commitOf, moveAgent });

  /** Notices when your chat stopped before its step was done. Orca and Claude answer once for all tasks. */
  async function watchChats(): Promise<void> {
    const isTheirTurn = (task: Task) => task.state.kind === 'running' && task.state.given && stepOf(task).who === MAIN;
    const watched = store.openTasks().filter(isTheirTurn);
    if (Date.now() - watchedAt < WATCH_EVERY_MS || !watched.length) return;
    watchedAt = Date.now();
    const [inOrca, running] = await Promise.all([watched.some(({ chat }) => chat?.terminal) ? host.sessions().catch(() => null) : null, chats().catch(() => null)]);
    for (const { id } of watched) {
      // The step may have ended while they answered.
      const task = store.task(id);
      const { state } = task;
      if (state.kind !== 'running' || !isTheirTurn(task)) continue;
      const look = lookAt(task, inOrca, running);
      if (!look) continue;
      const watch = watchNext(task, look, Date.now());
      const reminds = watch.remindedAt !== undefined && state.watch?.remindedAt === undefined;
      const stops = watch.stopped !== undefined && state.watch?.stopped === undefined;
      // A message that nobody read yet says enough, and an answer from you must not make room for a reminder. That one can still follow.
      const isTold = !task.message || task.message.readAt !== undefined;
      if (reminds && look.state !== 'closed' && !isTold) continue;
      if (isDeepStrictEqual(watch, state.watch)) continue;
      const after = store.record(id, { kind: 'watched', run: state.run, watch });
      // A closed chat hears of it when you open it again. Until then the card is amber, so that waits as long as the reminder does.
      if (isTold && (look.state === 'closed' ? stops : reminds)) post.put(id, reminderWords(after));
    }
  }

  /** The task may have changed while origin answered, and then the answer counts for nothing. */
  const isStillAway = (id: number, run: number) => {
    const { state } = store.task(id);
    return state.kind === 'away' && state.run === run;
  };

  async function lookAtOrigin(id: number, run: number, memory: { misses: number; green: boolean; closed: boolean }): Promise<void> {
    const seen = await origin.look(store.task(id));
    memory.misses = 0;
    // GitHub can say green for a moment before a check begins, so one look is not enough.
    const isSure = seen.state === 'merged' || (seen.state === 'green' && memory.green);
    // Closing and opening it again is a common way to start the checks once more.
    const isClosed = seen.state === 'closed' && memory.closed;
    memory.green = seen.state === 'green';
    memory.closed = seen.state === 'closed';
    if (isSure) return takeTurn(() => arrive(id, run));
    if (isClosed) return end(id, run);
    settle(id, run, seen);
  }

  /** In the queue of the checks, because it moves the main branch that they test with. */
  async function arrive(id: number, run: number): Promise<void> {
    if (!isStillAway(id, run)) return;
    arriving.add(id);
    try {
      await finishArrival(store.task(id), run);
    } finally {
      arriving.delete(id);
    }
  }

  async function finishArrival(task: Task, run: number): Promise<void> {
    const { id } = task;
    const { look, mergeThere, follow } = origin;
    const seen = landingOf(task.loop)?.kind === 'pull-request' ? await mergeThere(task, () => isStillAway(id, run)) : await look(task);
    if (seen.state === 'moved') return void store.record(id, { kind: 'overtaken', run, why: `${seen.into} got other commits after the test, so lgtm tests again before it merges` });
    if (seen.state !== 'merged') return settle(id, run, seen);
    const why = await follow(task);
    if (isStillAway(id, run)) store.record(id, { kind: 'passed', run, why, proof: [] });
    else tellLate(id, run, why);
    if (!isOpen(store.task(id))) await origin.leave(store.task(id));
  }

  async function end(id: number, run: number): Promise<void> {
    if (!isStillAway(id, run)) return;
    store.record(id, { kind: 'closed', run, why: 'Somebody closed the pull request on GitHub without merging it' });
    await origin.leave(store.task(id));
  }

  function settle(id: number, run: number, seen: Exclude<Awaited<ReturnType<Landings['look']>>, { state: 'merged' }>): void {
    switch (seen.state) {
      case 'waits':
        return void store.record(id, { kind: 'looked', run, says: seen.says, asks: seen.asks });
      case 'back':
        return void store.record(id, { kind: 'failed', run, why: seen.why, proof: [], change: true });
      // One look is not enough for these.
      case 'closed':
      case 'green':
        return;
      default:
        return seen satisfies never;
    }
  }

  return {
    /** Looks at every task whose work waits at origin. It has a round of its own, because the network can be slow. */
    async watchOrigin(): Promise<void> {
      const tasks = store.openTasks().flatMap(({ id, state }) => (state.kind === 'away' ? [{ id, run: state.run, key: `${id}/${state.run}` }] : []));
      for (const key of away.keys()) if (!tasks.some((task) => task.key === key)) away.delete(key);
      await Promise.all(tasks.map(async ({ id, run, key }) => {
        const memory = away.get(key) ?? { at: 0, busy: false, misses: 0, green: false, closed: false };
        if (memory.busy || Date.now() - memory.at < WATCH_EVERY_MS) return;
        away.set(key, Object.assign(memory, { at: Date.now(), busy: true }));
        try {
          await lookAtOrigin(id, run, memory);
        } catch (error) {
          memory.misses++;
          memory.green = false;
          const isYours = error instanceof NeedsYou || memory.misses >= MISSES_BEFORE_YOU;
          if (isYours && isStillAway(id, run)) store.record(id, { kind: 'looked', run, says: error instanceof NeedsYou ? error.message : `lgtm can not see the work at origin. ${message(error)}`, asks: true });
        } finally {
          memory.busy = false;
        }
      }));
    },

    /** Also when you ended the task a moment ago, and its checks still stop or its merge at origin is not over. */
    worksOn: (task: number) => busy.has(task) || checking.has(task) || arriving.has(task) || swarms.worksOn(task),

    /** lgtm runs checks or a merge now. */
    isChecking: () => checking.size > 0,

    /** Ends the work on a step that no longer counts. Without this an agent or a test run would go on unseen. */
    async stop(task: Task): Promise<void> {
      checking.get(task.id)?.abort();
      await Promise.all(lanesOf(task).map(async ({ state }) => {
        if (state.kind === 'running' && state.agent) await host.stopAgent(state.agent).catch(() => {});
      }));
    },

    /** One round over all open tasks. A task that is still busy from an earlier round is left alone. */
    async round(): Promise<void> {
      const watched = watchChats().catch((error) => console.error(`Your chats: ${message(error)}`));
      const entered = letIn();
      const others = swarms.round();
      const free = store.openTasks().filter((task) => !busy.has(task.id));
      await Promise.all(
        free.map(async (task) => {
          busy.add(task.id);
          try {
            await moveOn(task);
          } catch (error) {
            console.error(`Task ${task.id}: ${message(error)}`);
          } finally {
            busy.delete(task.id);
          }
        }),
      );
      await Promise.all([watched, entered, others]);
    },
  };
}

import { type Contest, DATABASE_IN_CONTEST, isHeldForDatabase, isUndecided } from './contest.ts';
import { errorLinesOf } from './error-lines.ts';
import { type Answer, type Help, HELP, helperName, helpersOf, leftOutWords, namesOfRungs, type Rung } from './help.ts';
import { isAtOrigin, wordsFor } from './landing.ts';
import type { Link } from './links.ts';
import { changeStep, isAgent, isBeforeYou, isMaker, judgesRound, landingOf, LGTM, type Loop, MAIN, ofStep, planned, type Rounds, type Step, usesTokens, withJudge, withoutJudge, workStep, YOU } from './loop.ts';
import { type Models, modelWords, type StepModel } from './models.ts';
import type { Place } from './place.ts';
import type { Judgement, Ruling, Shows } from './proof.ts';
import { type After, afterRound, type Failure, failedWords, isRung, MOST_ON_AUTO, type Next, type Round, roundName } from './rounds.ts';
import type { Group, PlannedFiles } from './split.ts';
import { agentOf, type Done, teamOf, isAtWork, isWhole, leaveTeam, type Mate, type MateAtWork, laneOf, nextJob, type Swarm, switchProblem, type Team, teamAtWork, withMate, withSwarm, withTeam } from './swarm.ts';
import { amount, type OverLimit, overWords } from './weigh.ts';

export type Risk = 'low' | 'medium' | 'high';
/**
 * `decisions` are the ids of the ones it makes true, and `after` those of the earlier parts it waits for. An older part has neither.
 * `later` means that the plan of an attempt named it although the task had parts already. lgtm adds only those that change the database.
 */
export type Part = { id: string; name: string; risk: Risk; changesDatabase: boolean; decisions?: string[]; after?: string[]; later?: true };
/** What the worker says it did not do. `part` is the id of the part it is about, if any. */
export type NotDone = { text: string; part?: string };
/** A part that is worked on again has no `doneAt`. */
export type PartWork = { startedAt?: number; doneAt?: number };
/**
 * `after` is the id of the earlier decision this one follows from. `at` is when it was saved.
 * Decisions saved before lgtm kept these have neither. `mine` means that only you can judge it, so no check has to show it.
 * `judge` means that no check can show it and a fresh agent judges it. No decision has both.
 * `answers` is the question that you answered with it, in its own words. An answer only clears something up, so no check has to show it either.
 */
export type Decision = { id: string; text: string; after?: string; at?: number; mine?: true; judge?: true; answers?: string };

/** An agent, in the words of the host. The core only keeps it. An older one ran in a terminal and has neither, and then the host says that it is gone. */
export type AgentRef = { id: string; chat: string };

/**
 * Your chat. `id` is Claude's own and stays the same when you open the chat again. `pid` is the Claude process that it runs in.
 * `terminal` is Orca's name of its terminal, and is missing for a chat outside Orca.
 */
export type ChatRef = { id: string; pid: number; terminal?: string };

/**
 * Why nobody read it yet. `closed`: the chat runs nowhere. `unsure`: lgtm can't tell which chat it is for, for example after "/clear".
 * `not listening`: the chat is idle, and no hook of it waits at lgtm. `held`: the chat took it, is idle, and did not read it.
 */
export type MessageProblem = 'closed' | 'unsure' | 'not listening' | 'held';

/**
 * What your chat must hear. `run` is there when it is about a step, which can be over before it is read.
 * `taken` says which listener got it last, in which Claude process, and how often it went to a listener of that process. Taken is not read.
 */
export type Message = {
  subject: string;
  body: string;
  at: number;
  run?: number;
  taken?: { by: string; pid: number; at: number; times: number };
  readAt?: number;
  problem?: MessageProblem;
};

/** The adviser is asked by itself only after this many failed tries of the work. */
export const FAILS_BEFORE_ADVICE = 2;

/** The wait between two tries when a program failed. A closed Orca would otherwise use up both within seconds. */
export const RETRY_AFTER_MS = 30_000;

/** One piece of work for the adviser or another agent that helps, as far as it got. `at` is when its agent started, or when it was asked while there is none. */
export type Errand = { at: number; given: boolean; agent?: AgentRef; waiting?: boolean };

/** Advice helps you choose. It never moves a task. In a loop the next worker gets it. */
export type Advice =
  /** `byItself` means that lgtm asked after failed tries, and not you. Without a `rung` it asked the adviser. */
  | ({ kind: 'asked'; ask: number; byItself?: true; rung?: 'researcher' } & Errand)
  /** Each of these agents works alone. Null stands for one that is done, and the round keeps what it said. */
  | { kind: 'asked'; ask: number; byItself: true; rung: 'brainstorm'; helpers: (Errand | null)[] }
  | { kind: 'given'; text: string; late: boolean }
  | { kind: 'none'; why: string };

/**
 * What lgtm saw of your chat while a step is its turn, in the Claude process `pid`. The time counts from `from`, or not at all while your answer is awaited. `remindedAt` is when lgtm noticed that it
 * stopped and reminded it, if its terminal was still open. `stopped` says why the step needs you.
 */
export type Watch = { pid?: number; from: number | null; remindedAt?: number; stopped?: string };

/** `options` are answers to choose from, when it came with any. */
export type Question = { question: string; options?: string[] };

/** One of an agent. Its number belongs to it alone in this task, because the same words can come twice. */
export type AgentQuestion = Question & { number: number };
/** What you said, with the number of the decision that it is now. `answers` is the number of the question of the agent that it answers, if any, and `question` has the words of that one. */
export type Heard = { decision: number; text: string; answers?: number; question?: string };

/** What the agent of a step asked you. `open` are its questions without an answer. `heard` is what you said since it asked, which it did not get yet. */
export type Asks = { open: AgentQuestion[]; heard: Heard[] };

type Running = { kind: 'running'; run: number; given: boolean; model?: StepModel; version?: string; heardAt?: number; waiting?: boolean; again?: true; watch?: Watch };

export type TaskState =
  /** The project was full, or the task waits for one in the queue. `turn` only says who comes before whom in the queue of the project, so numbers can be missing. `since` is when it came. */
  | { kind: 'queued'; turn: number; since: number }
  | { kind: 'ready' }
  /**
   * `given` is false until the work has reached whoever does the step. An agent starts with it. `waiting` means the agent needs a person.
   * `again` means this is the second try after a program failed. `watch` is only there while your terminal does the step.
   * `model` is there when an agent does it, but not for a step that began before lgtm knew models.
   * With `asks` its turn is over, and it goes on when it has your answers.
   */
  | (Running & { agent?: AgentRef; asks?: undefined })
  | (Running & { agent: AgentRef; asks: Asks })
  /** With `why`, a program failed and the step gets a second try. Without it, the usage limit was reached. */
  | { kind: 'paused'; until: number; why?: string }
  /** `commit` is the one that the parts in `approved` were approved at. */
  | { kind: 'your-turn'; approved: string[]; commit?: string }
  /** The step passed, but its agent would fix the things in `list` before the task goes on. You choose. `run` names the look that found them. */
  | { kind: 'remarks'; run: number; list: string[] }
  /** `unjudged` means nobody found a mistake in the work, so another try repeats only this step. `over` is there when the limit of tokens stopped the task before this step. */
  | { kind: 'needs-you'; why: string; unjudged?: true; over?: OverLimit }
  /** The work is at origin and not in the main branch there yet. `says` is what lgtm saw last, and `asks` means that it needs you. */
  | { kind: 'away'; run: number; since: number; says: string; asks: boolean }
  | { kind: 'done' }
  | { kind: 'abandoned'; why: string };

export type PullRequest = { number: number; url: string };

export type Task = {
  id: number;
  project: string;
  /** The name of the team it started with. Older tasks don't have one. */
  team?: string;
  title: string;
  /**
   * The branch it starts from and merges into, also when that is the main branch, because another one can become that while the task runs.
   * Ask `targetOf` for the name, because a task from before tasks had a target has none.
   */
  target?: string;
  /** What your chat knew and the decisions don't say. It stays in the database, so it is in no file and no commit. */
  handover?: string;
  decisions: Decision[];
  parts: Part[];
  /** What the last worker says will show each decision. */
  shows: Shows[];
  /** A copy, so editing a team never changes a running task. */
  loop: Loop;
  /** Your own choices of a model for this task. They count more than all the others. */
  yourModels?: Models;
  /** What the last plan chose. */
  plannedModels?: Models;
  /** What that plan calls risky, in the words of `riskOfPlan`. Its parts are not always those of the task, because the task keeps the ones that you know. */
  plannedRisk?: string;
  step: string;
  state: TaskState;
  runs: number;
  fails: Record<string, number>;
  /** Every round of a loop that failed, the oldest first. Only a task in a loop has them. */
  rounds?: Round[];
  /** How many of those are from before you last looked. They no longer count, and they stay as a record. */
  roundsBefore?: number;
  /** What the worker of this round said it did. It stays when only the code review is tried again. */
  did?: string;
  /** What an agent found about the decisions that it judges, the last time. */
  judged?: Judgement;
  /** Your own limit for this task in weighted tokens, or null for none. Without one the limit in Settings counts. */
  tokenLimit?: number | null;
  /** You let one more step run over the limit. It stays until that step has a result of its own, so the usage limit or a crash does not use it up. */
  oneMoreStep?: true;
  /** The worker named a test that doesn't exist, and was asked for the right name. That happens once, until you ask for changes or another try. */
  namesAsked?: true;
  /** When this task first said it changes the database. The earliest task goes first. */
  databaseSince?: number;
  /** The chat where you decide and the coding happens. Tasks from before 29 December 2026 get it with the first command. */
  chat?: ChatRef;
  /** The last thing your chat had to hear. */
  message?: Message;
  place: Place;
  /** False while the task's own copy of the folder is being made. */
  placeReady: boolean;
  /** The commit the work started from, so the page can show what changed since. */
  base?: string;
  /** The newest commit on the task's branch when you approved. Only this is merged, never what came later. */
  approvedCommit?: string;
  /** The target with the approved work in it, as lgtm tested it. That branch moves to exactly this commit. */
  testedCommit?: string;
  /** The last pull request of the task. It stays after the end, so you can still open it. */
  pullRequest?: PullRequest;
  /** The task's branch was pushed, so others can add to it there. */
  wasAtOrigin?: true;
  /** The commits that lgtm set out to push to that branch. The answer to a push can get lost, and then only origin knows whether it has them. */
  pushing?: string[];
  /** The commits of others that the page named before your yes, because they go to origin with this work. */
  alongSeen?: string[];
  /** How many questions its agents asked you, so that each has a number of its own. */
  questions?: number;
  /** A question of your chat that waits for your answer. What an agent asks stands in the state, see `questionOf`. */
  question?: string;
  /** Answers to choose from, when the question came with any. */
  options?: string[];
  /** When your terminal began and finished a part, by the id of the part. Helpers are not in it. */
  partWork?: Record<string, PartWork>;
  /** What the last worker says it left out. An empty list means nothing, and without a list it did not say. */
  notDone?: NotDone[];
  /** The tasks that must be ready before this one starts its next step. */
  after: number[];
  /** Why it waits for each of them. A link from before 30 December 2026 has no reason until it gets one. */
  afterWhy?: Record<number, string>;
  /** Only an attempt of a contest has it. */
  contest?: Contest;
  /** You let several agents do its work at the same time. */
  swarm?: Swarm;
  /** The swarm that you turned off. It keeps your number and what the plan said, in case you turn it on again. */
  swarmOff?: Swarm;
  /** The step that does the work began once. */
  workBegan?: true;
  /** Only in a view of the task for one of the other agents of its swarm, see `laneOf`. It is never saved. */
  mate?: number;
  /** Belongs to the stop the task is at, so it goes away when the task moves on. */
  advice?: Advice;
  asks?: number;
};

export type NewTask = Pick<Task, 'project' | 'title' | 'decisions' | 'parts' | 'loop' | 'place' | 'team' | 'target' | 'handover'> & { chat: ChatRef };

type Outcome = { why: string; proof: string[] };

/** `run` names the start that an answer belongs to, so a late answer from an older run is ignored. */
export type TaskEvent =
  /** There is room in the project. Only now is it known which folder is free. */
  | { kind: 'let-in'; place: Place }
  /** You changed the order of the queue. */
  | { kind: 'sorted'; turn: number }
  | { kind: 'place-ready' }
  | { kind: 'place-failed'; why: string }
  | { kind: 'started'; model?: StepModel }
  /** The model that really answered, in the words of Claude. */
  | { kind: 'ran'; run: number; model: string }
  /** `leftOut` says which lines of the plan lgtm could not use, and `risk` is what `riskOfPlan` says about it. */
  | { kind: 'models-planned'; models: Models; leftOut: string[]; risk?: string | null }
  /** You chose a model for a step, or took your choice back with null. */
  | { kind: 'model-chosen'; step: string; model: string | null }
  | { kind: 'launched'; run: number; agent: AgentRef; version?: string }
  /** `heard` is how many of your words the agent got, when it waited for them. */
  | { kind: 'given'; run: number; heard?: number }
  | { kind: 'watched'; run: number; watch: Watch }
  /** `notDone` is null when the worker did not say what it left out, and missing for a step that is not asked. */
  | ({ kind: 'passed'; run: number; testedCommit?: string; pullRequest?: PullRequest; notDone?: NotDone[] | null } & Outcome)
  /** The step passed, and `list` is what its agent would fix first. */
  | ({ kind: 'remarked'; run: number; list: string[] } & Outcome)
  /**
   * `change` means that only other work helps, so it goes back to who can change it, wherever the step goes else.
   * `failures` is what lgtm saw itself in a round of a loop, and `commit` the newest one then. `notInstalled` is the help that has no agent here.
   * `nothingToLookUp` means that the output of the checks has no words of a public tool.
   */
  | ({ kind: 'failed'; run: number; change?: true; failures?: Failure[]; commit?: string; notInstalled?: Rung[]; nothingToLookUp?: true } & Outcome)
  /** lgtm pushes the task's branch now, or it is at origin. What comes after can still fail, so each is saved on its own. */
  | { kind: 'pushing' | 'pushed'; run: number }
  /** The work is at origin now. `did` is for the history. */
  | { kind: 'sent-away'; run: number; did: string; says: string; asks: boolean; pullRequest?: PullRequest }
  /** What lgtm saw at origin. */
  | { kind: 'looked'; run: number; says: string; asks: boolean }
  /** The target got other commits, so the work is tested once more. Nobody failed, so it is no failed try. */
  | { kind: 'overtaken'; run: number; why: string }
  /** Somebody closed the pull request without merging it. */
  | { kind: 'closed'; run: number; why: string }
  /** The work reached origin or main just as you abandoned the task or sent it back. */
  | { kind: 'went-out'; run: number; why: string; pullRequest?: PullRequest }
  /** A program around the work failed, such as a closed terminal. Nobody judged the work itself. `stop` means that only you can solve it. */
  | ({ kind: 'broke'; run: number; stop?: true } & Outcome)
  /** The checks passed, but the worker named a test that doesn't exist. */
  | ({ kind: 'misnamed'; run: number } & Outcome)
  | { kind: 'limit-hit'; run: number; until: number }
  /** The task used more weighted tokens than its limit, so its next step does not start. For a task that stopped already, the limit in Settings is another one now. */
  | ({ kind: 'over-limit' } & OverLimit)
  /** You chose how many weighted tokens this task may use. Null means no limit. */
  | { kind: 'limit-set'; limit: number | null }
  /** The limit in Settings changed, and the task that stopped for it is within the new one. */
  | { kind: 'limit-lifted'; limit: number | null }
  /** The next step may start over the limit. What you said for the try before the stop still counts. */
  | { kind: 'one-more-step' }
  /** `leftOut` says what lgtm could not use in the PART lines of the plan. */
  | { kind: 'parts-set'; parts: Part[]; leftOut?: string[] }
  /** Your terminal began a part, or finished it. `part` is its number. */
  | { kind: 'part-worked'; part: number; done: boolean }
  | { kind: 'shows-set'; shows: Shows[] }
  /** `version` is what the agent saw when it began. */
  | { kind: 'judged'; run: number; version: string; rulings: Ruling[] }
  | { kind: 'asked'; question: string; options?: string[] }
  /** The agent of the step ended its turn with these questions, and waits for you. */
  | { kind: 'agent-asked'; run: number; questions: Question[] }
  /** The agent ended its work although you did not answer here, for example because you wrote in its terminal. */
  | { kind: 'went-ahead'; run: number }
  /** `under` is the number of the decision this one follows from, `mine` means that only you can judge it, and `judge` that an agent does. It closes the question of your chat, if there is one. `answers` says that it is the answer to it, and no decision of its own. */
  | { kind: 'decided'; text: string; under?: number; mine?: true; judge?: true; answers?: true }
  /** A decision that answers a question of the agent, by the number of that question. */
  | { kind: 'answered'; question: number; text: string; under?: number; mine?: true; judge?: true }
  /** A link that is there already gets the new reason. */
  | { kind: 'linked'; after: Link[] }
  | { kind: 'unlinked'; after: number[] }
  /**
   * `unproven` holds the decisions that nothing showed when you approved. `found` are the risky changes that lgtm saw itself, and each needs a yes like a part.
   * `looked` has the high-risk parts that you ticked one by one. With it the yes is for everything at once or for nothing.
   */
  | { kind: 'approved'; parts: string[]; looked?: string[]; unproven?: string[]; commit?: string; found?: Part[]; along?: string[] }
  /** From your check, or from what an agent found after your yes. */
  | { kind: 'changes-requested'; why: string; to?: string }
  /** You leave what an agent found as it is. */
  | { kind: 'went-on' }
  /** `change` means the work must become different, so it goes back to the step that can change it. */
  | { kind: 'retried'; why: string; change?: true }
  | { kind: 'advice-asked' }
  /** `helper` is the number of the agent, when lgtm asked several at once. */
  | { kind: 'advice-moved'; ask: number; helper?: number; errand: Errand }
  | { kind: 'advised'; ask: number; helper?: number; text: string }
  /** `unasked` means that the agent never began. */
  | { kind: 'no-advice'; ask: number; helper?: number; why: string; unasked?: true }
  /** The other attempts of its contest ended, so nothing holds it any more. */
  | { kind: 'left-alone' }
  /** You turned the swarm on with at most so many agents, or off with null. */
  | { kind: 'swarm-set'; most: number | null }
  /** What the plan says about the files of each part. */
  | { kind: 'files-planned'; planned: PlannedFiles }
  /** The work can be split, and `mates` are the agents beside the first one. All of them begin at the commit `from`. */
  | { kind: 'split'; from: string; first: Group; mates: (Group & { place: Place })[] }
  /** One agent does all of it. */
  | { kind: 'not-split'; why: string }
  /** Something happened to one of the other agents. It means the same there as it does for the agent of a step. */
  | { kind: 'mate'; mate: number; event: MateEvent }
  /** One of the other agents finished its parts. */
  | { kind: 'mate-done'; mate: number; run: number; tip: string; done: Done }
  /** The first agent finished a piece of its work. `unsolved` says why the clash that it had to solve is still there. */
  | { kind: 'own-done'; run: number; done: Done; unsolved?: string }
  /** `notInstalled` says why the packages of the joined work are missing. */
  | { kind: 'mate-joined'; mate: number; notInstalled?: string }
  | { kind: 'mate-clashed'; mate: number; files: string[]; why: string }
  /** lgtm can't join the work, and nobody did anything wrong. */
  | { kind: 'join-stuck'; why: string }
  /** The copy and the branch of this agent are gone, or `kept` says why one of them stays. */
  | { kind: 'mate-cleaned'; mate: number; kept?: string }
  /** `all` means that its whole contest ends, so no other attempt takes its place. */
  | { kind: 'abandoned'; why: string; all?: true };

/** What can happen to one of the other agents. */
export type MateEvent = Extract<TaskEvent, { kind: 'place-ready' | 'place-failed' | 'started' | 'launched' | 'given' | 'ran' | 'agent-asked' | 'went-ahead' | 'failed' | 'broke' | 'limit-hit' }>;

export class NotAllowed extends Error {}

/** Why your terminal no longer works on its step, or null when nothing looks wrong. */
export const stoppedTerminal = ({ state }: Task): string | null => (state.kind === 'running' && state.watch?.stopped) || null;

/** The agent of the step asked you something and did not go on yet. */
export const asksOf = ({ state }: Pick<Task, 'state'>): Asks | undefined => (state.kind === 'running' ? state.asks : undefined);
/** It waits for you, and not for lgtm to tell it your answers. */
export const waitsForAnswer = (task: Pick<Task, 'state'>): boolean => !!asksOf(task)?.open.length;
/** The task as each of its agents sees it, the first one first. Without a swarm that is only the task itself. */
export const lanesOf = (task: Task): Task[] => [task, ...(teamAtWork(task)?.mates ?? []).flatMap(({ number }) => laneOf(task, number) ?? [])];
/** All questions of its agents without an answer, each with who asks it. */
export const openQuestionsOf = (task: Task): (AgentQuestion & { asker: string })[] =>
  lanesOf(task).flatMap((lane) => (asksOf(lane)?.open ?? []).map((one) => ({ ...one, asker: askerOf(lane) })));
/** Agents of a swarm have the same name, so there the number says which one it is. */
export const askerOf = (lane: Task): string => (teamAtWork(lane) ? `agent ${agentOf(lane)}` : stepOf(lane).who);
/** The question that the task shows. One of your chat goes before those of the agents. Only one of an agent has an `asker` and a number. */
export function questionOf(task: Task): (Question & { asker?: string; number?: number }) | null {
  const { question, options } = task;
  if (question !== undefined) return { question, ...(options && { options }) };
  return openQuestionsOf(task)[0] ?? null;
}
/** The agents that work beside the first one now. */
export const matesAtWork = (task: Task): { mate: number; run: number; agent: AgentRef; waiting: boolean }[] =>
  lanesOf(task).slice(1).flatMap(({ mate, state }) => (state.kind === 'running' && state.agent ? [{ mate: mate!, run: state.run, agent: state.agent, waiting: !!state.waiting }] : []));

export const isOpen = (task: Task) => task.state.kind !== 'done' && task.state.kind !== 'abandoned';

const LIST = new Intl.ListFormat('en-GB');
export const namesOf = (ids: number[]) => `${ids.length === 1 ? 'task' : 'tasks'} ${LIST.format(ids.map(String))}`;

/** The reasons in one line. `named` puts the number of its task before each. */
export const reasonsOf = (links: Link[], named = links.length > 1): string =>
  links.map(({ task, why }) => (named ? `Task ${task}: ${why.replace(/\.$/, '')}` : why)).join('. ');

export function stepOf(task: Task, id = task.step): Step {
  const step = task.loop.steps.find((s) => s.id === id);
  if (!step) throw new Error(`Task ${task.id} has no step "${id}"`);
  return step;
}

/** The database makes a part high risk. A decision that does not exist is left out. A part waits only for earlier ones, so there is never a circle. */
function checked({ decisions = [], after = [], ...part }: Part, known: Decision[], earlier: Part[]): Part {
  const own = decisions.filter((id) => known.some((decision) => decision.id === id));
  const first = after.filter((id) => earlier.some((other) => other.id === id));
  return { ...part, ...(part.changesDatabase && { risk: 'high' }), ...(own.length && { decisions: own }), ...(first.length && { after: first }) };
}

function withParts(task: Task, parts: Part[], at: number): Task {
  const { databaseSince = at, ...rest } = task;
  const next = { ...rest, parts: parts.map((part, i) => checked(part, task.decisions, parts.slice(0, i))) };
  return parts.some((part) => part.changesDatabase) ? { ...next, databaseSince } : next;
}

/** With a `turn` the task waits in the queue of its project. */
export function createTask(id: number, input: NewTask & Pick<Task, 'contest'>, at: number, turn?: number): Task {
  const first = input.loop.steps[0]!;
  const task: Task = {
    ...input,
    id,
    decisions: input.decisions.map((decision) => ({ ...decision, at })),
    loop: structuredClone(input.loop),
    step: first.id,
    state: turn === undefined ? { kind: 'ready' } : { kind: 'queued', turn, since: at },
    runs: 0,
    fails: {},
    shows: [],
    after: [],
    placeReady: input.place.kind === 'normal',
  };
  return withParts(task, input.parts, at);
}

/** The parts that the task had before its plan stay. */
const withoutParts = ({ databaseSince: _, ...task }: Task): Task => ({ ...withoutPartWork(task), parts: task.parts.some(({ later }) => later) ? task.parts.filter(({ later }) => !later) : [] });
/** The ids of new parts are the same as before, but they name other work. */
const withoutPartWork = ({ partWork: _, ...task }: Task): Task => task;
/** A part that a worker began counts as finished, unless its list names it. */
function endParts(task: Task, notDone: NotDone[], at: number): Task {
  if (!task.partWork) return task;
  const work = Object.entries(task.partWork).filter(([id]) => !notDone.some(({ part }) => part === id));
  return { ...task, partWork: Object.fromEntries(work.map(([id, one]) => [id, { doneAt: at, ...one }])) };
}
/** The same for the parts of one agent of a swarm, while others still work. Nobody else says that these are done, so they count also when the agent never said that it began them. */
function endOwnParts(task: Task, notDone: NotDone[] | null, at: number, own: string[]): Task {
  if (!notDone || !own.length) return task;
  const { partWork, ...rest } = task;
  const others = Object.entries(partWork ?? {}).filter(([id]) => !own.includes(id));
  const done = own.filter((id) => !notDone.some(({ part }) => part === id)).map((id): [string, PartWork] => [id, { doneAt: at, ...partWork?.[id] }]);
  const all = [...others, ...done];
  return { ...rest, ...(all.length && { partWork: Object.fromEntries(all) }) };
}
/** Without a list the worker did not say what it left out. */
function handOver({ notDone: _, ...task }: Task, notDone: NotDone[] | null, at: number): Task {
  return notDone ? { ...endParts(task, notDone, at), notDone } : task;
}

type Asked = Extract<Advice, { kind: 'asked' }>;
export const rungOf = (asked: Asked): Rung => asked.rung ?? 'adviser';
/** The agents that still have to answer, each with its number. */
export const errandsOf = (advice: Advice | undefined): { helper: number; errand: Errand }[] =>
  advice?.kind !== 'asked' ? [] : advice.rung === 'brainstorm' ? advice.helpers.flatMap((errand, helper) => (errand ? [{ helper, errand }] : [])) : [{ helper: 0, errand: advice }];

/** An agent that helps a task now. `key` is its own among all of them. */
export type HelperAtWork = { key: string; rung: Rung; helper: number; agent: AgentRef; waiting: boolean };
export const helperKey = (task: number, ask: number, helper: number) => `${task}/${ask}/${helper}`;
export const helpersAtWork = ({ id, advice }: Pick<Task, 'id' | 'advice'>): HelperAtWork[] =>
  advice?.kind !== 'asked' ? [] : errandsOf(advice).flatMap(({ helper, errand: { agent, waiting } }) => (agent ? [{ key: helperKey(id, advice.ask, helper), rung: rungOf(advice), helper, agent, waiting: !!waiting }] : []));

/** Keeps with the newest round what became of one agent, when that round waits for it. */
function withAnswer(task: Task, helper: number, answer: Answer): Task {
  const round = task.rounds?.at(-1);
  if (!round) return task;
  const { advice, ...rest } = round;
  // An older lgtm asked, and the answer comes to this one.
  const help: Help | undefined = round.help ?? (advice === null && task.state.kind === 'ready' ? { rung: 'adviser', answers: [null] } : undefined);
  return help?.answers[helper] === null ? { ...task, rounds: task.rounds!.with(-1, { ...rest, help: { ...help, answers: help.answers.with(helper, answer) } }) } : task;
}

/** The task moves on, so nobody waits for the agents that did not answer yet. */
function withoutAdvice(task: Task, why = 'The task went on before it answered'): Task {
  const { advice: _, ...rest } = errandsOf(task.advice).reduce((now, { helper }) => withAnswer(now, helper, { none: why }), task);
  return rest;
}

function askAdviser(task: Task, at: number, byItself?: true): Task {
  const ask = (task.asks ?? 0) + 1;
  return { ...task, asks: ask, advice: { kind: 'asked', ask, at, given: false, ...(byItself && { byItself }) } };
}

/** What the next round of a loop waits for. */
function askHelp(task: Task, at: number, rung: Rung): Task {
  const ask = (task.asks ?? 0) + 1;
  const errand: Errand = { at, given: false };
  const count = helpersOf(rung);
  const asked = { kind: 'asked', ask, byItself: true } as const;
  const advice: Advice = rung === 'brainstorm' ? { ...asked, rung, helpers: Array.from({ length: count }, () => errand) }
    : rung === 'researcher' ? { ...asked, rung, ...errand } : { ...asked, ...errand };
  const help: Help = { rung, answers: Array.from({ length: count }, () => null) };
  return { ...task, asks: ask, advice, rounds: task.rounds!.with(-1, { ...task.rounds!.at(-1)!, help }) };
}

/** What became of one agent that helps. The round of a loop keeps it, and you read it beside a task that stopped. */
function answered(task: Task, asked: Asked, { helper = 0, ...event }: Extract<TaskEvent, { kind: 'advised' | 'no-advice' }>, at: number): Task {
  const answer: Answer = event.kind === 'advised' ? { text: event.text } : { none: event.why, ...(event.unasked && { unasked: true }) };
  const kept = withAnswer(task, helper, answer);
  if (asked.rung === 'brainstorm') {
    const helpers = asked.helpers.with(helper, null);
    return helpers.some((errand) => errand) ? { ...kept, advice: { ...asked, helpers } } : withoutAdvice({ ...kept, advice: { ...asked, helpers } });
  }
  if (asked.rung === 'researcher') return withoutAdvice(kept);
  return { ...kept, advice: event.kind === 'advised' ? { kind: 'given', text: event.text, late: at - asked.at > HELP.adviser.lateMs } : { kind: 'none', why: event.why } };
}

/** You looked at the work or asked for another try, so the loop counts from one again. */
const roundsFromOne = (task: Task): Task => (task.rounds ? { ...task, roundsBefore: task.rounds.length } : task);

function enter(task: Task, id: string): Task {
  const yours = stepOf(task, id).who === YOU;
  const comesBack = isBeforeYou(task.loop, id) && !isBeforeYou(task.loop, task.step);
  if (id !== workStep(task.loop)?.id) task = leaveTeam(task, 'The task went on without it');
  // The last criterion can go away while an agent judges it, and then no later round needs one.
  const loop = task.decisions.some(({ judge }) => judge) ? task.loop : withoutJudge(task.loop, id);
  return { ...withoutAdvice(comesBack ? roundsFromOne(task) : task), loop, step: id, state: yours ? { kind: 'your-turn', approved: [] } : { kind: 'ready' } };
}

function finishStep(task: Task): Task {
  if (isUndecided(task) && task.databaseSince !== undefined) return { ...withoutAdvice(task), state: { kind: 'needs-you', why: DATABASE_IN_CONTEST, unjudged: true } };
  const steps = task.loop.steps;
  const next = steps[steps.findIndex((step) => step.id === task.step) + 1];
  const { [task.step]: _, ...fails } = task.fails;
  return next ? enter({ ...task, fails }, next.id) : { ...withoutAdvice(task), fails, state: { kind: 'done' } };
}

/** The failed rounds that count now. */
export const roundsNow = ({ rounds = [], roundsBefore = 0 }: Pick<Task, 'rounds' | 'roundsBefore'>): Round[] => rounds.slice(roundsBefore);

/** The round that runs now, or null when none does. */
export function roundOf(task: Task): { number: number; of: Rounds } | null {
  const { loop, step, state } = task;
  if (loop.rounds === undefined || state.kind === 'needs-you' || !isOpen(task)) return null;
  return workStep(loop)?.id === step || judgesRound(loop, step) ? { number: roundsNow(task).length + 1, of: loop.rounds } : null;
}

const STOPPED: Record<Exclude<Next, 'go on' | Rung>, (rounds: Rounds, had: Rung[]) => string> = {
  'used up': (rounds) => rounds === 'auto' ? `lgtm stops a loop on auto after ${MOST_ON_AUTO} rounds, and the goal is not reached.` : `${rounds === 1 ? 'The only round is' : rounds === 2 ? 'Both rounds are' : `All ${rounds} rounds are`} used, and the goal is not reached.`,
  'same again': (_, had) => `The same thing failed again after lgtm asked ${namesOfRungs(had)}.`,
  nobody: () => 'The last rounds brought it no further.',
  'no adviser': () => 'The last rounds brought it no further, and this team does not ask the adviser.',
};

function failRound(task: Task, { why, failures, commit, notInstalled, nothingToLookUp }: Extract<TaskEvent, { kind: 'failed' }>, at: number): Task {
  const step = stepOf(task);
  const { did = '', ...rest } = task;
  const failed: Failure[] = failures?.length ? failures : [step.who === LGTM ? { kind: 'check', name: step.name, errors: errorLinesOf(why) } : { kind: 'review', name: step.name, says: why }];
  const round: Round = { number: roundsNow(task).length + 1, at, step: step.id, failed, did, ...(commit && { commit }) };
  const { next, had, leftOut, noFacts }: After = afterRound([...roundsNow(task), round], task.loop.rounds!, task.loop.adviser, notInstalled, !nothingToLookUp);
  const after: Task = { ...rest, rounds: [...(task.rounds ?? []), { ...round, ...(leftOut.length && { leftOut }), ...(noFacts && { noFacts }) }] };
  if (next === 'go on' || isRung(next)) {
    const again = enter(after, workStep(task.loop)!.id);
    return next === 'go on' ? again : askHelp(again, at, next);
  }
  const reasons = [STOPPED[next](task.loop.rounds!, had), leftOutWords(leftOut, noFacts), `Failed last: ${failedWords(failed)}`];
  return { ...after, state: { kind: 'needs-you', why: reasons.filter(Boolean).join(' ') } };
}

function failStep(task: Task, event: Extract<TaskEvent, { kind: 'failed' }>, at: number): Task {
  const { why, change } = event;
  const step = stepOf(task);
  if (judgesRound(task.loop, step.id)) return failRound(task, event, at);
  // The worker says that it can't be done, and a fresh one would only try the same.
  if (task.loop.rounds !== undefined && workStep(task.loop)?.id === step.id) return { ...task, state: { kind: 'needs-you', why: `${step.who} says that it can't be done. ${why}` } };
  const count = (ofStep(task.fails, step.id) ?? 0) + 1;
  const failed = { ...task, fails: { ...task.fails, [step.id]: count } };
  if (count < step.tries) return enter(failed, (change ? changeStep(task.loop) : undefined) ?? step.if_fails ?? step.id);
  const stopped: Task = { ...failed, state: { kind: 'needs-you', why } };
  return task.loop.adviser && count >= FAILS_BEFORE_ADVICE ? askAdviser(stopped, at, true) : stopped;
}

const TRIES_TO_SOLVE = 2;

/** An agent could not bring the work of two others together. Each one's work stays on its own branch. */
function unsolved(task: Task, why: string): Task {
  const team = teamAtWork(task)!;
  const mate = team.mates.find(({ number }) => team.job?.kind === 'clash' && number === team.job.mate)!;
  if (mate.state.kind !== 'clash') return enter(task, task.step);
  const { files, tries } = mate.state;
  const after = withMate(task, mate.number, (one) => ({ ...one, state: { ...mate.state as Extract<Mate['state'], { kind: 'clash' }>, tries: tries + 1 } }));
  if (tries + 1 < TRIES_TO_SOLVE) return enter(after, task.step);
  const where = mate.place.kind === 'copy' ? ` The work of agent ${mate.number} is on the branch ${mate.place.branch}.` : '';
  return { ...after, state: { kind: 'needs-you', why: `The work of agent ${mate.number} does not fit to the rest${files.length ? `, in ${files.join(', ')}` : ''}, and ${TRIES_TO_SOLVE} tries did not solve it. ${why.replace(/\.$/, '')}.${where}` } };
}

/** You want another try, so lgtm tries to join the work itself once more. You may have solved it meanwhile. */
function clashesFromZero(task: Task): Task {
  const team = teamAtWork(task);
  return team ? withTeam(task, { ...team, mates: team.mates.map((mate) => (mate.state.kind === 'clash' ? { ...mate, state: { kind: 'finished' } } : mate)) }) : task;
}

/** The step is done once the work of all its agents is joined. */
function passSwarm(task: Task, event: Extract<TaskEvent, { kind: 'passed' }>, at: number): Task {
  const { oneMoreStep: _, ...rest } = task;
  const said: Task = task.loop.rounds === undefined ? rest : { ...rest, did: event.why };
  return finishStep(handOver(said, event.notDone ?? null, at));
}

/** What happened to one of the other agents. Its state moves like the one of a step, and where a step would need you its parts go to the first agent. */
function changeMate(task: Task, number: number, event: MateEvent, at: number): Task {
  const lane = laneOf(task, number);
  if (!lane) return task;
  const end = (why: string) => withMate(task, number, (mate) => ({ ...mate, state: { kind: 'failed', why } }));
  if (event.kind === 'failed') return lane.state.kind === 'running' && lane.state.run === event.run ? end(event.why) : task;
  // Its copy can go away at any time, also while it works there.
  if (event.kind === 'place-failed') return end(event.why);
  const after = apply(lane, event, at);
  if (after === lane) return task;
  const { state, placeReady, runs, questions } = after;
  if (state.kind === 'needs-you') return end(state.why);
  return { ...withMate(task, number, (mate) => ({ ...mate, state: state as MateAtWork, placeReady })), runs, ...(questions !== undefined && { questions }) };
}

/** The run of this agent ended, so a late word of it counts for nothing. */
const isRunOf = ({ state }: Pick<Mate, 'state'>, run: number) => state.kind === 'running' && state.run === run;

const withoutOneMore = ({ oneMoreStep: _, ...task }: Task): Task => task;

const triesFromZero = ({ namesAsked: _, ...task }: Task): Task => ({ ...roundsFromOne(task), fails: {} });

/** Never after your yes, because the way back would cost you a second one. */
export function mayAskForNames(task: Task): boolean {
  return !task.namesAsked && stepOf(task).if_fails !== undefined && isBeforeYou(task.loop, task.step);
}

/** The step where another try of a stopped task begins. A step that nobody judged is only repeated, unless you ask for a change. Testing the same work once more changes nothing at origin. */
export const retryStep = (task: Task, change = false): Step =>
  stepOf(task, (change && stepOf(task).does === 'merge' && isAtOrigin(landingOf(task.loop)) ? changeStep(task.loop) : undefined)
    ?? (task.state.kind === 'needs-you' && task.state.unjudged && !change ? undefined : stepOf(task).if_fails) ?? task.step);

/** What you ask for with "Try again". Without a word, a task over its limit does only one more step. */
export const tryAgain = ({ state }: Task, why: string): TaskEvent =>
  !why && state.kind === 'needs-you' && state.over ? { kind: 'one-more-step' } : { kind: 'retried', why, ...(why && { change: true as const }) };

/** Who fixes what an agent found after your yes. It is always a step before your check, because only what you saw is merged. */
export function fixStep(task: Task): Step {
  const { steps } = task.loop;
  const own = steps.findIndex(({ id }) => id === stepOf(task).if_fails);
  return own >= 0 && own < steps.findIndex(({ who }) => who === YOU) ? steps[own]! : stepOf(task, workStep(task.loop)?.id);
}

/** What you approved at another commit no longer counts, because you have not seen what will be merged. */
const stillApproved = (state: Extract<TaskState, { kind: 'your-turn' }>, commit: string | undefined) => (state.commit === commit ? state.approved : []);

/** From now on it is a task like any other. */
const withoutRivals = ({ contest }: Task, picked = false): Pick<Task, 'contest'> => (contest && !contest.alone ? { contest: { ...contest, alone: true, ...(picked && { picked }) } } : {});

function approve(task: Task, already: string[], { parts: ids, looked, commit, found = [], along = [] }: Extract<TaskEvent, { kind: 'approved' }>): Task {
  const parts = [...task.parts, ...found];
  const chosen = ids.map((id) => {
    const part = parts.find((p) => p.id === id);
    if (!part) throw new NotAllowed(`Task ${task.id} has no part "${id}"`);
    return part;
  });
  if ((looked || chosen.length > 1) && chosen.some((part) => part.risk === 'high' && !looked?.includes(part.id))) {
    throw new NotAllowed('Approve each high-risk part on its own');
  }
  const approved = [...new Set([...already, ...ids])];
  const all = parts.every((part) => approved.includes(part.id));
  if (looked && !all) throw new NotAllowed('Something else needs your yes too, so nothing was approved. Load the page again to see it');
  // Nothing may be left to choose, when a risky change went away after you approved the rest.
  if (!all && chosen.length === 0) throw new NotAllowed('Say which parts you approve');
  const { approvedCommit: _, alongSeen: __, ...rest } = task;
  return all ? finishStep({ ...rest, ...withoutRivals(task, true), ...(commit && { approvedCommit: commit }), ...(along.length && { alongSeen: along }) }) : { ...task, state: { kind: 'your-turn', approved, ...(commit && { commit }) } };
}

/** An agent without an open question that heard all of your words simply goes on. */
function withAsks({ asks: _, ...rest }: Extract<TaskState, { asks: Asks }>, asks: Asks): TaskState {
  return asks.open.length || asks.heard.length ? { ...rest, asks } : rest;
}

/** An answer such as "No" says nothing without its question. */
export const answerText = (text: string, question: string) => `${text}\nYour answer to: ${question}`;

/** The numbers are what people and agents type. A decision only follows from an earlier one, so there is never a circle. */
export function parentProblem(number: number, under: number): string | null {
  if (under === number) return `Decision ${number} can't follow from itself`;
  if (under < 1) return `There is no decision ${under}. The first one is 1`;
  return under > number ? `Decision ${number} was made before decision ${under}, so it can't follow from it` : null;
}

const withQuestion = (text: string, question: string) => (text.includes(question) ? text : answerText(text, question));

/** An answer is saved with its question. A fresh agent finds only the decisions, and "No" says nothing there. */
export function decisionText(task: Task, event: Extract<TaskEvent, { kind: 'decided' | 'answered' }>): string {
  const asked = event.kind === 'answered' ? asksOf(task)?.open.find(({ number }) => number === event.question)?.question : event.answers && task.question;
  return asked ? withQuestion(event.text, asked) : event.text;
}

/** Decides for the whole task. Each of its agents that waits for an answer hears it, and the answer itself goes to the one that asked. */
function decide(task: Task, event: Extract<TaskEvent, { kind: 'decided' | 'answered' }>, at: number): Task {
  const asked = event.kind === 'answered' ? lanesOf(task).slice(1).find((lane) => asksOf(lane)?.open.some(({ number }) => number === event.question)) : undefined;
  const team = teamAtWork(task);
  if (!team) return decideIn(task, event, at);
  const after = decideIn(asked ?? task, event, at);
  if (after === asked || after === task) return task;
  const text = decisionText(asked ?? task, event);
  const heard: Heard = { decision: after.decisions.findLastIndex((one) => one.text === text) + 1, text };
  const isNew = after.decisions.length > task.decisions.length;
  const tell = (state: TaskState): TaskState => (isNew && state.kind === 'running' && state.asks ? { ...state, asks: { ...state.asks, heard: [...state.asks.heard, heard] } } : state);
  const { decisions, judged, loop, state } = after;
  // `after` is a view of the task when another agent asked, so only what a decision changes goes back.
  const own: Task = asked ? { ...task, decisions, loop, ...(judged && { judged }), state: tell(task.state) } : after;
  return withTeam(own, { ...team, mates: team.mates.map((mate) => (isAtWork(mate) ? { ...mate, state: (mate.number === asked?.mate ? state : tell(mate.state)) as MateAtWork } : mate)) });
}

function decideIn(task: Task, event: Extract<TaskEvent, { kind: 'decided' | 'answered' }>, at: number): Task {
  const { decisions, state } = task;
  const { under, mine, judge } = event;
  if (judge && task.loop.rounds === undefined) throw new NotAllowed(`Task ${task.id} works in no loop, so no agent judges its decisions. The user looks at them anyway. Nothing changed.`);
  const text = decisionText(task, event);
  const open = asksOf(task)?.open ?? [];
  const answers = event.kind === 'answered' ? event.question : undefined;
  if (answers !== undefined && !open.some(({ number }) => number === answers)) {
    const all = openQuestionsOf(task);
    const others = all.length ? `The open ones are ${LIST.format(all.map(({ number }) => String(number)))}. ` : '';
    throw new NotAllowed(`Question ${answers} of task ${task.id} does not wait for an answer now. ${others}Nothing changed.`);
  }
  const same = decisions.findLastIndex((decision) => decision.text === text);
  // "Yes", "No" and "Yes" again to one question must end with "Yes", because a fresh agent finds only the decisions.
  const asked = open.find(({ number }) => number === answers)?.question;
  const question = asked ?? (event.kind === 'decided' && event.answers ? task.question : undefined);
  const isOverruled = question !== undefined && decisions.slice(same + 1).some((decision) => decision.answers === question);
  const known = isOverruled ? -1 : same;
  const number = known < 0 ? decisions.length + 1 : known + 1;
  if (under !== undefined) {
    if (under > decisions.length) {
      throw new NotAllowed(`Task ${task.id} has no decision ${under}. ${decisions.length ? `Give a number from 1 to ${decisions.length}` : 'It has none yet, so leave out --under'}`);
    }
    const problem = parentProblem(number, under);
    if (problem) throw new NotAllowed(`${problem}. Nothing changed.`);
  }
  const after = under === undefined ? undefined : decisions[under - 1]!.id;
  const old = decisions[known];
  const change = { ...(after !== undefined && { after }), ...(mine && { mine }), ...(judge && { judge }) };
  const isOthersNow = !!old && ((!!mine && !old.mine) || (!!judge && !old.judge));
  const changes = isOthersNow || (!!old && after !== undefined && old.after !== after);
  // Only words that name no question of the agent can be about the one of your chat.
  const ofChat = answers === undefined ? task.question : undefined;
  // Only the command or the page knows that. A requirement that came in between must not pass for an answer, because that one needs no proof.
  const isAnswer = event.kind === 'decided' && event.answers;
  if (isAnswer && ofChat === undefined) {
    throw new NotAllowed(`No question of your chat waits for an answer in task ${task.id}. ${open.length ? `To answer the agent, add the number of its question: --answer ${open[0]!.number}` : 'Leave out --answer, and write "mine | text" when it needs no proof because only the user can judge it'}. Nothing changed.`);
  }
  const answered = asked ?? (isAnswer ? ofChat : undefined);
  if (old && !changes && answers === undefined && ofChat === undefined) return task;
  const { question: _, options: __, ...rest } = task;
  const withoutMarks = ({ mine: _, judge: __, ...decision }: Decision): Decision => decision;
  const next: Task = {
    ...(ofChat === undefined ? task : rest),
    ...(!old ? { decisions: [...decisions, { id: `d${number}`, text, ...change, ...(answered !== undefined && { answers: answered }), at }] } : changes && { decisions: decisions.with(known, { ...(mine || judge ? withoutMarks(old) : old), ...change }) }),
  };
  // What an agent found before somebody else was to judge it counts no more, also when it comes back to an agent.
  if (isOthersNow && task.judged) next.judged = { ...task.judged, rulings: task.judged.rulings.filter(({ decision }) => decision !== old.id) };
  if (judge) next.loop = withJudge(task.loop);
  else if (old?.judge && !next.decisions.some((one) => one.judge)) next.loop = withoutJudge(task.loop, task.step);
  if (state.kind !== 'running' || !state.asks || (old && answers === undefined && ofChat === undefined)) return next;
  const heard: Heard = { decision: number, text: ofChat === undefined ? text : withQuestion(text, ofChat), ...(answers !== undefined && { answers }), ...(asked !== undefined && { question: asked }) };
  return { ...next, state: { ...state, asks: { open: open.filter((one) => one.number !== answers), heard: [...state.asks.heard, heard] } } };
}

/** What is still open of the agent's last message. That one stays the same until it hears you, so it can have questions that you answered already. */
const stillOpen = ({ heard }: Pick<Asks, 'heard'>, questions: Question[]) => questions.filter(({ question }) =>
  // An older lgtm did not save the words of the question on their own.
  !heard.some((one) => (one.question === undefined ? one.answers !== undefined && one.text.includes(question) : one.question === question)));

const isSameQuestion = (one: Question, other: Question) => one.question === other.question && JSON.stringify(one.options) === JSON.stringify(other.options);

function workOnPart(task: Task, { part: number, done }: Extract<TaskEvent, { kind: 'part-worked' }>, at: number): Task {
  const { id, parts, partWork = {} } = task;
  const step = stepOf(task);
  if ((task.state.kind !== 'running' && !matesAtWork(task).length) || (step.who !== MAIN && !isMaker(task.loop, step.id))) throw new NotAllowed(`Task ${id} is at "${step.name}", and your terminal has no step to do there. Nothing changed.`);
  const part = parts[number - 1];
  if (!part) throw new NotAllowed(`Task ${id} has no part ${number}. ${parts.length ? `Give a number from 1 to ${parts.length}` : 'It has no parts'}`);
  const { startedAt, doneAt } = partWork[part.id] ?? {};
  if (done ? doneAt !== undefined : startedAt !== undefined && doneAt === undefined) return task;
  const now: PartWork = done ? { ...(startedAt !== undefined && { startedAt }), doneAt: at } : { startedAt: at };
  return { ...task, partWork: { ...partWork, [part.id]: now } };
}

function chooseModel(task: Task, { step: id, model }: Extract<TaskEvent, { kind: 'model-chosen' }>): Task {
  const step = task.loop.steps.find((one) => one.id === id);
  if (!step) throw new NotAllowed(`Task ${task.id} has no step "${id}"`);
  if (!isAgent(step)) throw new NotAllowed(`No agent does "${step.name}", so it can't get a model`);
  const { yourModels = {}, ...rest } = task;
  if ((ofStep(yourModels, id) ?? null) === model) return task;
  const { [id]: _, ...others } = yourModels;
  const next = model === null ? others : { ...others, [id]: model };
  return Object.keys(next).length ? { ...rest, yourModels: next } : rest;
}

/** What can happen to a task in the queue. Everything else belongs to a step, and none of its steps has started. */
const IN_QUEUE: TaskEvent['kind'][] = ['let-in', 'sorted', 'asked', 'decided', 'answered', 'model-chosen', 'swarm-set', 'linked', 'unlinked', 'left-alone', 'abandoned'];

/** Returns the same task object when the event changes nothing. */
export function apply(task: Task, event: TaskEvent, at: number): Task {
  const { state } = task;
  const refuse = (): never => {
    throw new NotAllowed(`Task ${task.id} is "${state.kind}" at "${stepOf(task).name}", so it can't take "${event.kind}"`);
  };
  if (state.kind === 'queued' && !IN_QUEUE.includes(event.kind)) {
    throw new NotAllowed(`Task ${task.id} is in the queue, so none of its steps has started. lgtm starts it by itself when there is room`);
  }

  switch (event.kind) {
    case 'let-in': {
      if (state.kind !== 'queued') return refuse();
      const { place } = event;
      // It comes after the open tasks that change the database, also after those that came later than this one.
      return { ...task, state: { kind: 'ready' }, place, placeReady: place.kind === 'normal', ...(task.databaseSince !== undefined && { databaseSince: at }) };
    }
    case 'sorted':
      if (state.kind !== 'queued') return refuse();
      return state.turn === event.turn ? task : { ...task, state: { ...state, turn: event.turn } };
    case 'place-ready':
      return { ...task, placeReady: true };
    case 'place-failed':
      return state.kind === 'ready' ? { ...task, state: { kind: 'needs-you', why: event.why } } : refuse();
    case 'started': {
      const due = state.kind === 'ready' || (state.kind === 'paused' && state.until <= at);
      if (!due) return refuse();
      const run = task.runs + 1;
      const heard = isAgent(stepOf(task)) ? { heardAt: at } : {};
      const again = state.kind === 'paused' && state.why !== undefined ? { again: true as const } : {};
      // Help that takes too long is not waited for.
      const late = task.advice?.kind === 'asked' ? `No answer in ${HELP[rungOf(task.advice)].lateMs / 60_000} minutes` : undefined;
      if (task.step === workStep(task.loop)?.id) task = { ...task, workBegan: true };
      const team = task.mate === undefined ? teamAtWork(task) : undefined;
      const job = team && nextJob(team);
      if (team && !job) return refuse();
      if (team && job) task = withTeam(task, { ...team, job });
      return { ...withoutAdvice(task, late), runs: run, state: { kind: 'running', run, given: false, ...(event.model && { model: event.model }), ...heard, ...again } };
    }
    case 'ran':
      if (state.kind !== 'running' || state.run !== event.run || !state.model || state.model.ran === event.model) return task;
      return { ...task, state: { ...state, model: { ...state.model, ran: event.model } } };
    case 'models-planned': {
      if (!isOpen(task)) return refuse();
      const { plannedModels: before, plannedRisk: _, ...rest } = task;
      const models = Object.fromEntries(Object.entries(event.models).filter(([id]) => planned(task.loop).some((step) => step.id === id)));
      const some = Object.keys(models).length > 0;
      return some || before || event.leftOut.length ? { ...rest, ...(some && { plannedModels: models, ...(event.risk && { plannedRisk: event.risk }) }) } : task;
    }
    case 'model-chosen':
      return isOpen(task) ? chooseModel(task, event) : refuse();
    case 'launched': {
      if (state.kind !== 'running' || state.run !== event.run) return task;
      const { asks: _, ...rest } = state;
      return { ...task, state: { ...rest, given: true, agent: event.agent, ...(event.version && { version: event.version }) } };
    }
    case 'given': {
      if (state.kind !== 'running' || state.run !== event.run) return task;
      if (!state.asks) return { ...task, state: { ...state, given: true } };
      // You can decide more while the agent is told.
      return { ...task, state: withAsks({ ...state, waiting: false, heardAt: at }, { ...state.asks, heard: state.asks.heard.slice(event.heard) }) };
    }
    case 'went-ahead':
      if (state.kind !== 'running' || state.run !== event.run || !state.asks?.open.length) return task;
      return { ...task, state: withAsks({ ...state, heardAt: at }, { ...state.asks, open: [] }) };
    case 'watched':
      return state.kind === 'running' && state.run === event.run ? { ...task, state: { ...state, watch: event.watch } } : task;
    case 'passed':
    case 'remarked':
    case 'failed':
    case 'broke':
    case 'misnamed':
    case 'limit-hit':
      if (event.run > task.runs) return refuse();
      // The agents of a swarm finished one after the other, so none of them runs when the step itself is done.
      if (event.kind === 'passed' && teamAtWork(task)) return state.kind === 'ready' && isWhole(teamAtWork(task)!) ? passSwarm(task, event, at) : task;
      if ((state.kind !== 'running' && state.kind !== 'away') || state.run !== event.run) return task;
      // Work at origin only arrives or comes back. Nothing else runs there.
      if (state.kind === 'away' && event.kind !== 'passed' && event.kind !== 'failed') return task;
      if (task.oneMoreStep && event.kind !== 'broke' && event.kind !== 'limit-hit') return apply(withoutOneMore(task), event, at);
      if (event.kind === 'passed') {
        if (task.loop.rounds !== undefined && workStep(task.loop)?.id === task.step) task = { ...task, did: event.why };
        if (event.notDone !== undefined) return finishStep(handOver(task, event.notDone, at));
        if (stepOf(task).does !== 'test-together') return finishStep({ ...task, ...(event.pullRequest && { pullRequest: event.pullRequest }) });
        const { testedCommit: _, ...rest } = task;
        return finishStep({ ...rest, ...(event.testedCommit && { testedCommit: event.testedCommit }) });
      }
      if (event.kind === 'remarked') return { ...task, state: { kind: 'remarks', run: event.run, list: event.list } };
      if (event.kind === 'failed') return failStep(task, event, at);
      if (event.kind === 'misnamed') return mayAskForNames(task) ? enter({ ...task, namesAsked: true }, stepOf(task).if_fails!) : refuse();
      if (event.kind === 'broke') {
        const { why, stop } = event;
        // Its agent is gone, and nothing failed at work. A fresh one finds your answers among the decisions.
        if (!stop && asksOf(task)) return enter(task, task.step);
        return { ...task, state: stop || (state.kind === 'running' && state.again) ? { kind: 'needs-you', why, unjudged: true } : { kind: 'paused', until: at + RETRY_AFTER_MS, why } };
      }
      return { ...task, state: { kind: 'paused', until: event.until } };
    case 'over-limit': {
      const { used, limit, uncounted } = event;
      const stopped = state.kind === 'needs-you' ? state.over : undefined;
      if (stopped?.used === used && stopped.limit === limit && stopped.uncounted === uncounted) return task;
      if ((!stopped && state.kind !== 'ready' && state.kind !== 'paused') || !usesTokens(stepOf(task)) || task.oneMoreStep) return refuse();
      return { ...task, state: { kind: 'needs-you', why: overWords(event), unjudged: true, over: { used, limit, ...(uncounted && { uncounted }) } } };
    }
    case 'limit-set': {
      if (!isOpen(task)) return refuse();
      const { limit } = event;
      if (limit === null && task.loop.rounds === 'auto') throw new NotAllowed(`Task ${task.id} works in a loop on auto, and that always has a limit of tokens. Choose a higher one instead`);
      const used = state.kind === 'needs-you' ? state.over?.used : undefined;
      if (used !== undefined && limit !== null && limit <= used) throw new NotAllowed(`The task used ${amount(used)} weighted tokens already, so choose a higher limit`);
      if (used !== undefined) return enter({ ...task, tokenLimit: limit }, task.step);
      return task.tokenLimit === limit ? task : { ...task, tokenLimit: limit };
    }
    case 'limit-lifted':
    case 'one-more-step':
      if (state.kind !== 'needs-you' || !state.over) return refuse();
      return enter(event.kind === 'one-more-step' ? { ...task, oneMoreStep: true } : task, task.step);
    case 'pushing':
    case 'pushed': {
      const { approvedCommit: commit, pushing = [] } = task;
      if (state.kind !== 'running' || state.run !== event.run || stepOf(task).does !== 'merge' || !commit) return task;
      if (event.kind === 'pushed') return task.wasAtOrigin ? task : { ...task, wasAtOrigin: true };
      return pushing.includes(commit) ? task : { ...task, pushing: [...pushing, commit] };
    }
    case 'sent-away': {
      if (event.run > task.runs || stepOf(task).does !== 'merge' || !task.testedCommit || !isAtOrigin(landingOf(task.loop))) return refuse();
      if (state.kind !== 'running' || state.run !== event.run) return task;
      const { says, asks, pullRequest } = event;
      return { ...task, ...(pullRequest && { pullRequest }), state: { kind: 'away', run: event.run, since: at, says, asks } };
    }
    case 'looked':
      if (state.kind !== 'away' || state.run !== event.run || (state.says === event.says && state.asks === event.asks)) return task;
      return { ...task, state: { ...state, says: event.says, asks: event.asks } };
    case 'overtaken':
      if ((state.kind !== 'away' && state.kind !== 'running') || state.run !== event.run || stepOf(task).does !== 'merge') return task;
      return enter(task, stepOf(task).if_fails ?? task.step);
    case 'closed':
      return state.kind === 'away' && state.run === event.run ? { ...withoutAdvice(task), state: { kind: 'abandoned', why: event.why } } : task;
    case 'went-out':
      if (event.run > task.runs || ((state.kind === 'running' || state.kind === 'away') && state.run === event.run)) return task;
      // A new object, so that the history gets its line. The task itself stays as it is.
      if (isOpen(task)) return { ...task };
      if (state.kind !== 'abandoned' || task.runs !== event.run || stepOf(task).does !== 'merge') return task;
      return { ...task, ...(event.pullRequest && { pullRequest: event.pullRequest }), state: { kind: 'abandoned', why: `${state.why.replace(/\.$/, '')}. But the work went out just before that: ${event.why}` } };
    case 'parts-set':
      // Your yes covers the parts you saw, so none may come after it.
      if (!isOpen(task) || !isBeforeYou(task.loop, task.step)) return refuse();
      return withParts(withoutPartWork(task), event.parts, at);
    case 'part-worked':
      return workOnPart(task, event, at);
    case 'shows-set':
      return isOpen(task) ? { ...task, shows: event.shows } : refuse();
    case 'judged':
      if (state.kind !== 'running' || state.run !== event.run || stepOf(task).does !== 'judge') return task;
      return { ...task, judged: { run: event.run, at, version: event.version, rulings: event.rulings } };
    case 'asked': {
      if (!isOpen(task)) return refuse();
      if (task.question === event.question && String(task.options) === String(event.options)) return task;
      const { options: _, ...rest } = task;
      return { ...rest, question: event.question, ...(event.options?.length && { options: event.options }) };
    }
    case 'agent-asked': {
      if (event.run > task.runs || !isMaker(task.loop, task.step) || !event.questions.length) return refuse();
      if (state.kind !== 'running' || state.run !== event.run) return task;
      if (!state.agent) return refuse();
      const { asks } = state;
      const asked = stillOpen({ heard: asks?.heard ?? [] }, event.questions);
      if (asks && asked.length === asks.open.length && asked.every((one) => asks.open.some((other) => isSameQuestion(one, other)))) return task;
      let { questions = 0 } = task;
      // A question that it asks once more keeps its number, because the page may show it now.
      const open = asked.map((one) => ({ ...one, number: asks?.open.find(({ question }) => question === one.question)?.number ?? ++questions }));
      return { ...task, questions, state: { ...state, agent: state.agent, waiting: false, asks: { open, heard: asks?.heard ?? [] } } };
    }
    case 'decided':
    case 'answered':
      return isOpen(task) ? decide(task, event, at) : refuse();
    case 'linked': {
      const after = [...new Set([...task.after, ...event.after.map((link) => link.task)])];
      const afterWhy: Task['afterWhy'] = { ...task.afterWhy, ...Object.fromEntries(event.after.map((link) => [link.task, link.why])) };
      if (after.every((id) => afterWhy[id] === task.afterWhy?.[id])) return task;
      return isOpen(task) ? { ...task, after, afterWhy } : refuse();
    }
    case 'unlinked': {
      const after = task.after.filter((id) => !event.after.includes(id));
      if (after.length === task.after.length) return task;
      if (!isOpen(task)) return refuse();
      const { afterWhy = {}, ...rest } = task;
      const left = Object.entries(afterWhy).filter(([id]) => after.includes(Number(id)));
      return { ...rest, after, ...(left.length && { afterWhy: Object.fromEntries(left) }) };
    }
    case 'approved':
      return state.kind === 'your-turn' ? approve(task, stillApproved(state, event.commit), event) : refuse();
    case 'changes-requested': {
      if (state.kind !== 'your-turn' && state.kind !== 'remarks') return refuse();
      const to = event.to ?? (state.kind === 'remarks' ? fixStep(task).id : stepOf(task).if_fails);
      if (to === undefined) throw new NotAllowed('Say which step should make the change');
      const order = task.loop.steps.map((step) => step.id);
      if (!order.includes(to) || order.indexOf(to) >= order.indexOf(task.step)) {
        throw new NotAllowed(`"${to}" is not a step before your review`);
      }
      return enter(triesFromZero(task), to);
    }
    case 'went-on':
      return state.kind === 'remarks' ? finishStep(task) : refuse();
    case 'retried':
      // From origin the work comes back only for a change. Everything else goes on there by itself.
      if (state.kind !== 'needs-you' && !(state.kind === 'away' && event.change)) return refuse();
      if (state.kind === 'needs-you' && state.over) return event.change ? enter({ ...triesFromZero(task), oneMoreStep: true }, retryStep(task, true).id) : refuse();
      // The new plan brings parts of its own.
      return enter(triesFromZero(isHeldForDatabase(task) ? withoutParts(task) : clashesFromZero(task)), retryStep(task, event.change).id);
    case 'advice-asked':
      if (state.kind !== 'needs-you' && state.kind !== 'your-turn') return refuse();
      return task.advice?.kind === 'asked' ? task : askAdviser(task, at);
    case 'advice-moved':
    case 'advised':
    case 'no-advice': {
      const { advice } = task;
      const { ask, helper = 0 } = event;
      if (advice?.kind !== 'asked' || advice.ask !== ask || !errandsOf(advice).some((one) => one.helper === helper)) return task;
      if (event.kind !== 'advice-moved') return answered(task, advice, event, at);
      return { ...task, advice: advice.rung === 'brainstorm' ? { ...advice, helpers: advice.helpers.with(helper, event.errand) } : { ...advice, ...event.errand } };
    }
    case 'swarm-set': {
      const { most } = event;
      if (most === (task.swarm?.most ?? null)) return task;
      const problem = switchProblem(task);
      if (problem) throw new NotAllowed(`${problem}. Nothing changed.`);
      const { swarm, swarmOff, ...rest } = task;
      return { ...rest, ...withSwarm(task.loop, most, swarm ?? swarmOff) };
    }
    case 'files-planned': {
      const { swarm, swarmOff } = task;
      if (!isOpen(task) || swarm?.split) return task;
      if (swarm) return { ...task, swarm: { ...swarm, planned: event.planned } };
      return swarmOff ? { ...task, swarmOff: { ...swarmOff, planned: event.planned } } : task;
    }
    case 'split':
    case 'not-split': {
      if (!task.swarm || task.swarm.split || state.kind !== 'ready' || task.step !== workStep(task.loop)?.id) return refuse();
      if (event.kind === 'not-split') return { ...task, swarm: { ...task.swarm, split: { why: event.why } } };
      const mates = event.mates.map((mate, i): Mate => ({ ...mate, number: i + 2, placeReady: false, state: { kind: 'ready' } }));
      return withTeam(task, { from: event.from, first: event.first, mates, did: [] });
    }
    case 'mate':
      return changeMate(task, event.mate, event.event, at);
    case 'mate-done': {
      const mate = teamAtWork(task)?.mates.find(({ number }) => number === event.mate);
      if (!mate || !isRunOf(mate, event.run)) return task;
      return withMate(endOwnParts(task, event.done.notDone, at, mate.parts), mate.number, (one) => ({ ...one, state: { kind: 'finished' }, tip: event.tip, done: { ...event.done, at } }));
    }
    case 'own-done': {
      const team = teamAtWork(task);
      if (!team?.job || state.kind !== 'running' || state.run !== event.run) return task;
      if (event.unsolved !== undefined) return unsolved(task, event.unsolved);
      const { job, ...rest } = team;
      const parts = job.kind === 'own' ? team.first.parts : job.kind === 'rest' ? team.mates.filter(({ number }) => job.mates.includes(number)).flatMap((mate) => mate.parts) : [];
      const mates = team.mates.map((mate): Mate => {
        // Its commits are in the branch now, and lgtm still has to install what they need.
        if (job.kind === 'clash' && mate.number === job.mate) return { ...mate, state: { kind: 'finished' } };
        return job.kind === 'rest' && job.mates.includes(mate.number) && mate.state.kind === 'failed' ? { ...mate, state: { kind: 'taken', why: mate.state.why } } : mate;
      });
      return enter(withTeam(endOwnParts(task, event.done.notDone, at, parts), { ...rest, mates, did: [...team.did, { ...event.done, at, job }] }), task.step);
    }
    case 'mate-joined':
    case 'mate-clashed': {
      const mate = teamAtWork(task)?.mates.find(({ number }) => number === event.mate);
      if (mate?.state.kind !== 'finished') return task;
      return withMate(task, mate.number, (one) => ({ ...one, state: event.kind === 'mate-joined' ? { kind: 'joined' } : { kind: 'clash', files: event.files, why: event.why, tries: 0 } }));
    }
    case 'join-stuck':
      return teamAtWork(task) && state.kind === 'ready' ? { ...task, state: { kind: 'needs-you', why: event.why, unjudged: true } } : task;
    case 'mate-cleaned': {
      const mate = teamOf(task)?.mates.find(({ number }) => number === event.mate);
      if (!mate || (mate.cleaned && mate.cleaned.kept === event.kept)) return task;
      return withMate(task, mate.number, (one) => ({ ...one, cleaned: event.kept === undefined ? {} : { kept: event.kept } }));
    }
    case 'left-alone': {
      if (!isOpen(task) || !isUndecided(task)) return task;
      const alone = { ...task, ...withoutRivals(task) };
      return isHeldForDatabase(task) ? finishStep(alone) : alone;
    }
    case 'abandoned':
      return isOpen(task) ? { ...withoutAdvice(leaveTeam(task, 'You abandoned the task')), state: { kind: 'abandoned', why: event.why } } : refuse();
  }
}

/** What the page and the commands say about a task that is done. Without a tested commit there was nothing to bring anywhere. */
export function doneWords({ loop, testedCommit }: Task): string {
  const landing = landingOf(loop);
  return landing && !testedCommit ? 'Done. There was nothing left to merge' : wordsFor(landing).done;
}

/** `model` is there on the lines of a try that an agent did. */
export type HistoryLine = { step: string; what: string; went: 'well' | 'badly' | null; why: string; proof: string[]; model?: StepModel };

const openOf = (task: Task) => (asksOf(task)?.open ?? []).map(({ number, question }) => `question ${number}: ${question}`).join(' / ');

function failedLine(before: Task, after: Task): string {
  const step = stepOf(before);
  const round = roundOf(before);
  if (!round) return `${step.name} failed, try ${after.fails[step.id]} of ${step.tries}`;
  if (!judgesRound(before.loop, step.id)) return `${step.name} stopped the loop in ${roundName(round)}`;
  return `${step.name} failed in ${roundName(round)}${after.advice?.kind === 'asked' ? `, so lgtm asks ${HELP[rungOf(after.advice)].name}` : ''}`;
}

/** At the start of a sentence. */
function helperOf({ advice }: Task, helper = 0): string {
  const name = helperName(advice?.kind === 'asked' ? rungOf(advice) : 'adviser', helper);
  return `${name[0]!.toUpperCase()}${name.slice(1)}`;
}

/** Only what you would want to know about one of the other agents. */
function mateLine(before: Task, { mate, event }: Extract<TaskEvent, { kind: 'mate' }>, after: Task, line: (what: string, went?: null, why?: string) => HistoryLine): HistoryLine | null {
  const now = teamOf(after)?.mates.find(({ number }) => number === mate);
  const who = `Agent ${mate}`;
  if (now?.state.kind === 'failed') return line(`${who} stopped, so agent 1 does its parts`, null, now.state.why);
  const lane = laneOf(after, mate);
  switch (event.kind) {
    case 'started':
      return line(`${who} started`, null, event.model?.refused);
    case 'agent-asked':
      return lane && waitsForAnswer(lane) ? line(`${who} asks you ${openOf(lane)}`) : null;
    case 'went-ahead':
      return line(`${who} went on without your answer to ${openOf(laneOf(before, mate) ?? before)}`);
    case 'broke':
      return line(`${who} could not go on, so lgtm tries it once more`, null, event.why);
    case 'limit-hit':
      return line(`${who} paused until ${new Date(event.until).toISOString()}`, null, 'Usage limit reached');
    default:
      return null;
  }
}

export const NEW_TRY = 'You asked for another try';
/** Your own words need no other proof. */
export const saidByYou = ({ what }: Pick<HistoryLine, 'what'>) => what.startsWith('You ');

export function describe(before: Task, event: TaskEvent, after: Task): HistoryLine | null {
  const step = stepOf(before);
  const line = (what: string, went: HistoryLine['went'] = null, why = '', proof: string[] = []) => ({
    step: step.id, what, went, why, proof,
  });
  const leftOutWords = (all: string[] = []) => (all.length ? `Left out: ${all.join('. ')}` : '');
  const ofTry = ({ state }: Task, one: HistoryLine): HistoryLine => (state.kind === 'running' && state.model ? { ...one, model: state.model } : one);
  switch (event.kind) {
    case 'sorted':
    case 'launched':
    case 'given':
    case 'ran':
    case 'pushing':
    case 'pushed':
    case 'shows-set':
    case 'judged':
    case 'part-worked':
    case 'advice-moved':
      return null;
    case 'watched': {
      const stopped = stoppedTerminal(after);
      return stopped && !stoppedTerminal(before) ? line(stopped) : null;
    }
    case 'let-in':
      return line('The task left the queue, because there was room');
    case 'place-ready':
      return line('The copy of the folder is ready');
    case 'place-failed':
      return line('The copy of the folder could not be made', 'badly', event.why);
    case 'started':
      return ofTry(after, line(`${step.name} started, done by ${step.who}`, null, event.model?.refused));
    case 'models-planned': {
      const chosen = Object.entries(after.plannedModels ?? {}).map(([id, model]) => `${model} for ${stepOf(before, id).name}`);
      const why = [chosen.length && event.risk && `In this plan ${event.risk}`, leftOutWords(event.leftOut)].filter(Boolean).join('. ');
      return line(chosen.length ? `The plan chose ${LIST.format(chosen)}` : 'The plan chose no model', null, why);
    }
    case 'model-chosen': {
      const { name } = stepOf(before, event.step);
      return line(event.model === null ? `Model for ${name}: no longer your own choice` : `Model for ${name}: ${modelWords({ by: 'you', name: event.model })}`);
    }
    case 'passed':
      return ofTry(before, line(`${step.name} passed`, 'well', event.why, event.proof));
    case 'remarked':
      return ofTry(before, line(`${step.name} passed, with ${event.list.length === 1 ? 'one thing' : `${event.list.length} things`} to fix first`, 'well', event.why, event.proof));
    case 'failed':
      return ofTry(before, line(failedLine(before, after), 'badly', event.why, event.proof));
    case 'misnamed':
      return line(`${step.name} went back to ${stepOf(after).name}, because a named test did not run`, 'badly', event.why, event.proof);
    case 'broke':
      return ofTry(before, line(`${step.name} could not go on, so ${after.state.kind === 'needs-you' ? 'the task stopped' : 'lgtm tries it once more'}`, null, event.why, event.proof));
    case 'sent-away':
      return line(event.did);
    case 'looked':
      return event.asks && before.state.kind === 'away' && !before.state.asks ? line(`${step.name} needs you`, null, event.says) : null;
    case 'overtaken':
      return line(`${step.name} went back to ${stepOf(after).name}`, null, event.why);
    case 'closed':
      return line('The task ended, because its pull request was closed', null, event.why);
    case 'went-out':
      return line(isOpen(after) ? 'The work went out just before you sent it back' : 'The work went out just before you abandoned the task', null, event.why);
    case 'limit-hit':
      return ofTry(before, line(`${step.name} paused until ${new Date(event.until).toISOString()}`, null, 'Usage limit reached'));
    case 'over-limit':
      return before.state.kind === 'needs-you' ? null : line(`${step.name} did not start, because ${event.uncounted ? 'lgtm can\'t count the tokens' : 'the task is over its limit of tokens'}`, null, overWords(event));
    case 'limit-set':
      return line(event.limit === null ? 'You removed the limit of tokens for this task' : `You set the limit of this task to ${amount(event.limit)} weighted tokens`);
    case 'limit-lifted':
      return line(`The limit is ${event.limit === null ? 'off' : `${amount(event.limit)} weighted tokens`} now, so the task goes on`);
    case 'one-more-step':
      return line('You let one more step run, although ' + (before.state.kind === 'needs-you' && before.state.over?.uncounted ? "lgtm can't count the tokens" : 'the task is over its limit of tokens'));
    case 'parts-set':
      return line(`Parts set: ${after.parts.map((part) => `${part.name} (${part.risk})`).join(', ') || 'none'}`, null, leftOutWords(event.leftOut));
    case 'asked':
      return line(`Question for you: ${event.question}`);
    case 'agent-asked':
      return waitsForAnswer(after) ? line(`${askerOf(after)} asks you ${openOf(after)}`) : null;
    case 'went-ahead':
      return line(`${askerOf(before)} went on without your answer to ${openOf(before)}`);
    case 'decided':
    case 'answered': {
      const text = decisionText(before, event);
      return line(`${['You decided', ...(event.under === undefined ? [] : [`following from ${event.under}`]), ...(event.mine ? ['and only you can judge it'] : event.judge ? ['and an agent judges it'] : [])].join(', ')}: ${text}`);
    }
    case 'linked': {
      const changed = after.after.filter((id) => after.afterWhy?.[id] !== before.afterWhy?.[id]);
      const [known, fresh] = [changed.filter((id) => before.after.includes(id)), changed.filter((id) => !before.after.includes(id))];
      const what = [fresh.length && `Waits for ${namesOf(fresh)} from now on`, known.length && `New reason to wait for ${namesOf(known)}`].filter(Boolean).join('. ');
      return line(what, null, reasonsOf(changed.map((task) => ({ task, why: after.afterWhy![task]! }))));
    }
    case 'unlinked':
      return line(`No longer waits for ${namesOf(before.after.filter((id) => !after.after.includes(id)))}`);
    case 'approved': {
      const names = [...before.parts, ...(event.found ?? [])].filter((part) => event.parts.includes(part.id)).map((part) => part.name);
      const what = names.length ? `You approved ${names.join(', ')}` : 'You approved the result';
      const unproven = event.unproven ?? [];
      const { state } = before;
      const dropped = state.kind === 'your-turn' && state.approved.length > stillApproved(state, event.commit).length;
      const why = [unproven.length && `Nothing showed: ${unproven.join('; ')}`, dropped && 'The code changed, so your earlier approvals no longer count'].filter(Boolean).join('. ');
      return line(unproven.length ? `${what}, without evidence` : what, 'well', why);
    }
    case 'changes-requested':
      return line(`You asked for changes, back to ${stepOf(after).name}`, 'badly', event.why);
    case 'went-on':
      return line('You went on without fixing it', null, before.state.kind === 'remarks' ? before.state.list.join('\n') : '');
    case 'retried':
      return line(after.step === before.step ? `${NEW_TRY} of ${step.name}` : `${NEW_TRY}, back to ${stepOf(after).name}`, null, event.why);
    case 'swarm-set':
      return line(event.most === null ? 'You turned the swarm off' : `You turned the swarm on, with up to ${event.most} agents`);
    case 'files-planned':
    case 'mate-cleaned':
      return event.kind === 'mate-cleaned' && event.kept !== undefined ? line(`Something of agent ${event.mate} stays`, null, event.kept) : null;
    case 'split': {
      const names = (group: Group) => group.parts.map((id) => after.parts.find((part) => part.id === id)?.name ?? id).join(', ');
      return line(`${event.mates.length + 1} agents do ${step.name} at the same time`, null, [event.first, ...event.mates].map((group, i) => `Agent ${i + 1}: ${names(group)}`).join('. '));
    }
    case 'not-split':
      return line(`One agent does ${step.name}`, null, event.why);
    case 'mate':
      return mateLine(before, event, after, line);
    case 'mate-done':
      return line(`Agent ${event.mate} finished its work`, null, event.done.why, event.done.proof);
    case 'own-done': {
      const job = teamAtWork(before)?.job;
      if (event.unsolved !== undefined) return line(`Agent 1 did not bring the work of agent ${job?.kind === 'clash' ? job.mate : ''} together with the rest${after.state.kind === 'needs-you' ? ', so the task stopped' : ', so another one tries it'}`, null, event.unsolved, event.done.proof);
      const what = job?.kind === 'clash' ? `solved the clash with agent ${job.mate}` : job?.kind === 'rest' ? `finished the parts of ${LIST.format(job.mates.map((mate) => `agent ${mate}`))}` : 'finished its own work';
      return ofTry(before, line(`Agent 1 ${what}`, null, event.done.why, event.done.proof));
    }
    case 'mate-joined':
      return event.notInstalled === undefined ? line(`lgtm joined the work of agent ${event.mate}`)
        : line(`lgtm joined the work of agent ${event.mate}, but could not install the packages`, null, event.notInstalled);
    case 'mate-clashed':
      return line(`lgtm can't join the work of agent ${event.mate}, so agent 1 does it`, null, event.why);
    case 'join-stuck':
      return line('lgtm could not join the work of the agents, so the task stopped', null, event.why);
    case 'left-alone':
      return line(`The other attempts ended, so attempt ${after.contest!.letter} goes on alone`);
    case 'abandoned':
      return line('You abandoned the task', null, event.why);
    case 'advice-asked':
      return line('You asked the adviser');
    case 'advised':
      return line(`${helperOf(before, event.helper)} answered`, null, event.text);
    case 'no-advice': {
      const who = helperOf(before, event.helper);
      return line(who === 'The adviser' ? 'No advice' : `Nothing came from t${who.slice(1)}`, null, event.why);
    }
  }
}

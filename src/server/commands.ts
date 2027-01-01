import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { brief, decisionsText, judgeBrief, historyText, type Known, knownText, roundLines } from '../core/brief.ts';
import { alsoDecided, attemptIds, contestWords, isUndecided, MOST_ATTEMPTS, unheardWords } from '../core/contest.ts';
import { landingFor } from '../core/landing.ts';
import { type Link, linkCommand, readLink } from '../core/links.ts';
import { BUILDER, contested, isCheckedNext, isMaker, landingOf, looped, loopedProblem, MAIN, MOST_ROUNDS, quick, REVIEWER, type Rounds, type Team, withJudge, withMerge, workStep } from '../core/loop.ts';
import { modelWords } from '../core/models.ts';
import { readNotDone, wrongPart } from '../core/not-done.ts';
import { isClear, PART, partFrom } from '../core/parts.ts';
import { judge } from '../core/proof.ts';
import { roundTitle } from '../core/rounds.ts';
import { readShows, SHOWS_FORMS } from '../core/shows.ts';
import { branchOf, type Place } from '../core/place.ts';
import { goesOnWords, isWaiting, type Limits, projectIsFull, queueWords, waitsFor, waitsForTasks } from '../core/schedule.ts';
import { MOST_AGENTS } from '../core/split.ts';
import { swarmProblem, teamAtWork, teamOf, withSwarm } from '../core/swarm.ts';
import { apply, asksOf, type Decision, doneWords, helpersAtWork, isOpen, lanesOf, matesAtWork, NotAllowed, openQuestionsOf, parentProblem, type Part, roundOf, stepOf, stoppedTerminal, type Task, type TaskEvent, tryAgain } from '../core/task.ts';
import { amount } from '../core/weigh.ts';
import { namedFiles } from '../folders/copy.ts';
import { findEnvFiles } from '../folders/env-files.ts';
import { portIsFree } from '../folders/place.ts';
import { type Project, readTeam } from '../store/files.ts';
import { readTeamFiles } from '../store/teams.ts';
import type { Store } from '../store/store.ts';
import type { StepModels } from './models.ts';
import type { Caller, Post } from './post.ts';
import type { StartFrom } from './start-from.ts';
import type { TokenCounter } from './tokens.ts';

export type Call = { args: string[]; cwd: string } & Caller;

type Options = {
  home: string;
  store: Store;
  post: Pick<Post, 'callerOf'>;
  limits: Limits;
  stopWork: (task: Task) => Promise<void>;
  versionOf: (folder: string) => Promise<string>;
  /** The files that a merge of the task's branch would leave out. */
  leftOut: (task: Task) => Promise<string[]>;
  removeCopy: (task: Task) => Promise<void>;
  startFrom: StartFrom;
  /** The branch that a task merges into. */
  targetOf: (task: Task) => Promise<string>;
  findProject: (cwd: string) => Promise<{ id: string; project: Project; isNew: boolean }>;
  knownFor: (task: Pick<Task, 'id' | 'title' | 'decisions' | 'project'>) => Known;
  askAdviser: (id: number) => Task;
  readTasks: () => string;
  /** `also` are places that are chosen already and belong to no task yet. */
  choosePlace: (task: { id: number; projectFolder: string }, also?: { place: Place }[]) => Promise<Place>;
  models: Pick<StepModels, 'all'>;
  tokens: Pick<TokenCounter, 'limitOf'>;
  /** Whether Claude finds this agent when it starts in the folder of the project. */
  isInstalled: (agent: string, projectFolder: string) => boolean;
};

const USAGE = `lgtm start "title" --handover "what was rejected and why, which files matter, what the user cares about" [--decision "text"]... [--decision "under 1 | text"]... [--decision "mine | text"]... [--decision "judge | text"]... [--part "low|medium|high[, database][, for 1 2][, after 1] | name"]... [--after "3 | what it needs from task 3"]... [--quick | --loop 5 | --loop auto | --loop off | --contest [2|3] [--way "how this attempt works"]...] [--swarm [2-5]] [--team name] [--project folder] [--into branch] [--leave]
     --swarm is worth it for large work with parts that are really apart. It can be faster, it costs more tokens, and the result is not better
lgtm link <task> --after "3 | what it needs from task 3"...
lgtm unlink <task> --after <task>...
lgtm decide <task> "what the user decided"|"mine | what only the user can judge"|"judge | what an agent judges in a loop" [--under <number of an earlier decision>] [--answer [<number of the agent's question>]] [--only]
lgtm ask <task> "question for the user" [--option "answer to choose"]...
lgtm done <task> --run <number> --why "text" --not-done "what you left out and why"|"3 | why"|nothing... [--proof "text"]... [--shows "one of the lines below"]... [--leave] [--failed]
${SHOWS_FORMS.map((form) => `     --shows "${form}"`).join('\n')}
lgtm part <task> <number of a part> [--done]
lgtm history <task> [--all | --whole] [--line <number>]
lgtm here <task>
lgtm retry <task> [--why "text"]
lgtm abandon <task> --why "text"
lgtm remove <task>
lgtm advice <task>
lgtm learn
lgtm limit
lgtm ports`;

const templateOf = (agent: string) => join(import.meta.dirname, '../../templates/agents', `${agent}.md`);
const WHAT_BELONGS_IN = 'what was rejected and why, which files matter, and what the user cares about';

const lower = (words: string) => `${words.charAt(0).toLowerCase()}${words.slice(1)}`;

const text = { type: 'string' } as const;
const texts = { type: 'string', multiple: true } as const;
const flag = { type: 'boolean' } as const;

const PART_LINE = new RegExp(String.raw`^\s*${PART}\s*$`, 'i');
/** `known` is how many decisions the same command has. */
function readPart(input: string, index: number, known: number): Part {
  const found = PART_LINE.exec(input);
  if (!found || !isClear(found)) throw new NotAllowed(`Write a part as "low | name", "high, database | name" or "high, for 1 3, after 2 | name" with the numbers of its decisions and of the earlier parts it waits for, not "${input}"`);
  const part = partFrom(found, index);
  const wrong = part.decisions?.map((id) => Number(id.slice(1))).find((number) => number < 1 || number > known);
  if (wrong !== undefined) throw new NotAllowed(`There is no decision ${wrong}: "${input}"`);
  const later = part.after?.map((id) => Number(id.slice(1))).find((number) => number < 1 || number > index);
  if (later !== undefined) throw new NotAllowed(`Part ${index + 1} can only wait for an earlier part, and ${later} is not one: "${input}"`);
  return part;
}

const MARK = String.raw`(?:mine|judge|under\s+[^\s,|]+)`;
const MARKED = new RegExp(String.raw`^\s*(${MARK}(?:\s*[,|]\s*${MARK})*)\s*\|([\s\S]*)$`, 'i');
/** Only the user can judge "mine | text", and a fresh agent judges "judge | text" in a loop. "under 1 | text" follows from decision 1, and "mine, under 1 | text" is both. */
function readMarks(input: string): { text: string; under?: number; mine?: true; judge?: true } {
  const [, marks, rest] = MARKED.exec(input) ?? [];
  if (marks === undefined) return { text: input };
  const all = marks.split(/[,|]/).map((mark) => mark.trim().toLowerCase());
  const [mine, judge] = [all.includes('mine'), all.includes('judge')];
  const unders = all.filter((mark) => mark !== 'mine' && mark !== 'judge').map((mark) => Number(mark.slice('under'.length)));
  const text = rest!.trim();
  if (mine && judge) throw new NotAllowed(`Either the user judges a decision or an agent does, so mark it "mine" or "judge" and not both: "${input}"`);
  if (unders.length > 1 || !unders.every(Number.isInteger) || !text) throw new NotAllowed(`Write a decision as "text", "under 1 | text", "mine | text", "judge | text" or "mine, under 1 | text", not "${input}"`);
  return { text, ...(unders.length && { under: unders[0]! }), ...(mine && { mine }), ...(judge && { judge }) };
}

/** Here "under 1" means the first --decision of the same command. */
function readDecision(input: string, index: number): Decision {
  const { under, ...decision } = readMarks(input);
  const problem = under === undefined ? null : parentProblem(index + 1, under);
  if (problem) throw new NotAllowed(`${problem}: "${input}"`);
  return { id: `d${index + 1}`, ...decision, ...(under !== undefined && { after: `d${under}` }) };
}

/** How many rounds the task gets, or null for a normal one. The rounds of a team only say what to ask for, because a loop needs a goal that the user agreed on. */
function readRounds(input: string | undefined, isQuick: boolean, team: Team): Rounds | null {
  if (input === undefined) {
    if (isQuick || team.loop === undefined) return null;
    const first = team.loop === 'auto' ? 'Agree on the goal with the user first, and tell them the limit that lgtm limit prints. Then' : 'Agree on the goal with the user first, and then';
    throw new NotAllowed(`Nothing started. The team ${team.name} works in rounds. ${first} start with --loop ${team.loop}, or with --loop off for a normal task`);
  }
  const wanted = input.trim().toLowerCase();
  if (wanted === 'off') return null;
  const rounds = wanted === 'auto' ? wanted : /^\d+$/.test(wanted) ? Number(wanted) : 0;
  if (rounds !== 'auto' && (rounds < 1 || rounds > MOST_ROUNDS)) throw new NotAllowed(`Nothing started. Give --loop a number of rounds from 1 to ${MOST_ROUNDS}, such as --loop 5, or --loop auto, or --loop off. Not "${input}"`);
  if (isQuick) throw new NotAllowed('Nothing started. Use --quick or --loop, not both. Quick has no code review, and a loop needs it');
  return rounds;
}

/** Takes an option such as `--contest` or `--contest 3` out of the words. Its number can be left out, and then it is `usual`. */
function takeCount(args: string[], option: string, usual: number, most: number, rule: string): { rest: string[]; count: number | null } {
  const at = args.findIndex((arg) => arg === option || arg.startsWith(`${option}=`));
  if (at < 0) return { rest: args, count: null };
  const given = args[at] === option ? (/^-?\d+$/.test(args[at + 1] ?? '') ? args[at + 1]! : undefined) : args[at]!.slice(option.length + 1);
  const count = given === undefined ? usual : Number(given);
  if (!(Number.isInteger(count) && count >= 2 && count <= most)) throw new NotAllowed(`Nothing started. ${rule}: ${option}, or ${option} ${most}. Not "${given}"`);
  return { rest: args.toSpliced(at, args[at] === option && given !== undefined ? 2 : 1), count };
}
const takeContest = (args: string[]) => takeCount(args, '--contest', 2, MOST_ATTEMPTS, `A contest has 2 or ${MOST_ATTEMPTS} attempts`);
const takeSwarm = (args: string[]) => takeCount(args, '--swarm', MOST_AGENTS, MOST_AGENTS, `A swarm has from 2 up to ${MOST_AGENTS} agents`);

/** Takes an option such as `--under 2` out of the words. Everything else belongs to the decision, also words that look like an option. */
function takeNumber(args: string[], option: '--under' | '--answer', what: string): { words: string[]; number?: number } {
  const at = args.findIndex((arg) => arg === option || arg.startsWith(`${option}=`));
  if (at < 0) return { words: args };
  const joined = args[at] !== option;
  const number = joined ? args[at]!.slice(option.length + 1) : args[at + 1];
  if (!number || !/^\d+$/.test(number)) throw new NotAllowed(`Give the number of ${what}: lgtm decide 3 "text" ${option} 2`);
  return { words: args.toSpliced(at, joined ? 1 : 2), number: Number(number) };
}

function readId(input: string | undefined, example: string): number {
  if (!input || !/^\d+$/.test(input)) throw new NotAllowed(`Give the number of the task, for example: ${example}`);
  return Number(input);
}

/** What a new project does after the user's yes, by its merge strategy. */
const MERGES: Record<Project['merge'], string> = {
  lgtm: "After the user's yes, lgtm tests the work together with the branch it merges into, and merges it there on this computer. It does not push. The user can choose another merge strategy in Settings.",
  push: "After the user's yes, lgtm tests the work together with the main branch, merges it on this computer and pushes main to origin, because General in Settings says so. The user can choose another merge strategy there.",
  'pull-request': "After the user's yes, lgtm tests the work together with the main branch and opens a pull request on GitHub, because General in Settings says so. The user can choose another merge strategy there.",
  branch: "After the user's yes, lgtm tests the work together with the main branch and pushes its branch, because General in Settings says so. The user can choose another merge strategy there.",
  hand: "After the user's yes, the user merges the branch, because General in Settings says so. The user can choose another merge strategy there.",
};
/** What happens with the .env files of a new project. lgtm never finds a site by itself where there are any. */
const ENV_FILES: Record<Project['env_files'], string> = {
  leave: 'This project has .env files. lgtm does not copy them and does not start the site, because they may belong to the real site. The settings of the project can change that.',
  copy: 'This project has .env files. A copy of the project gets them too, because General in Settings says so. lgtm does not start the site by itself, because they may belong to the real site. The settings of the project can change that.',
};

export function createCommands({ home, store, post, limits, stopWork, versionOf, leftOut, removeCopy, startFrom, targetOf, findProject, choosePlace, knownFor, askAdviser, readTasks, models, tokens, isInstalled }: Options) {
  /** Without it the loop would stop at the step Judge. */
  function checkJudge(folder: string, said: string): void {
    if (isInstalled(REVIEWER, folder)) return;
    throw new NotAllowed(`${said} The agent ${REVIEWER} judges a decision that is marked "judge", and Claude does not find it. Copy ${templateOf(REVIEWER)} to .claude/agents in your user folder, and then try again`);
  }

  const taskFrom = (input: string | undefined) => store.task(readId(input, 'lgtm history 3'));

  /** For a command that does the task's work: lgtm tells this chat from then on. Outside a chat nobody can hear anything, so it changes nothing. */
  async function movesTo(task: Task, call: Call): Promise<Task> {
    const chat = await post.callerOf(call, task.chat);
    if (chat && !isOurs(chat.id)) store.setChat(task.id, chat);
    // A contest began in one chat, and it ends in one.
    if (chat && !isOurs(chat.id)) for (const { id } of rivalsOf(task)) store.setChat(id, chat);
    return store.task(task.id);
  }

  /** The other attempts of a contest, while you did not pick one. */
  const rivalsOf = (task: Task): Task[] => (isUndecided(task) ? store.attemptsOf(task.id).filter((one) => one.id !== task.id && isOpen(one)) : []);

  /** The task as the agent in this chat sees it, when it works on it now. */
  const laneWith = (task: Task, chat: string | undefined): Task | undefined => lanesOf(task).find(({ state }) => state.kind === 'running' && state.agent !== undefined && state.agent.chat === chat);

  /** An agent that lgtm started for one step can use these commands too, but it ends after that step. */
  const isOurs = (chat: string) => store.agents.all().some((agent) => agent.chat === chat) || store.openTasks().some((task) =>
    laneWith(task, chat) !== undefined || helpersAtWork(task).some(({ agent }) => agent.chat === chat));

  /** Whether an agent of lgtm runs this command. */
  async function isOurAgent(call: Call): Promise<boolean> {
    const caller = await post.callerOf(call);
    return !!caller && isOurs(caller.id);
  }

  /**
   * What it prints holds everything a message is about. It counts once the chat took the message, or once the page asked you to do something about it.
   * Before that only a helper of the chat may have run this.
   */
  async function hasRead(task: Task, call: Call): Promise<void> {
    const { message, chat } = task;
    if (!(message?.taken || message?.problem) || message.readAt !== undefined || !chat) return;
    if ((await post.callerOf(call, chat))?.id === chat.id) store.told(task.id, message);
  }

  function where(task: Task): string {
    const later = isOpen(task) && !isWaiting(task) && waitsForTasks(task, store.tasksInPlay());
    return later ? `${now(task)}. The next step waits for ${later}` : now(task);
  }

  /** Your chat answers by the number, because other words of yours are no answer to the agent. */
  function openQuestions(task: Task): string {
    const open = openQuestionsOf(task);
    const { name } = stepOf(task);
    return `${name} waits for the user to answer ${[...new Set(open.map(({ asker }) => asker))].join(' and ')}. ${open.map(({ number, question, options }) =>
      `Question ${number}: ${question}${options ? ` (${options.join(' / ')})` : ''}`).join(' ')} To save an answer, run lgtm decide ${task.id} "the answer" --answer ${open[0]!.number}, with the number of its question`;
  }

  function now(task: Task): string {
    const { state } = task;
    const step = stepOf(task);
    switch (state.kind) {
      case 'queued':
        return lower(queueWords(task, store.tasksInPlay()));
      case 'running':
        if (openQuestionsOf(task).length) return openQuestions(task);
        if (asksOf(task)) return goesOnWords(task, store.tasksInPlay(), limits);
        return stoppedTerminal(task) ?? `${step.name} is being done by ${step.who === MAIN ? 'the main terminal' : matesAtWork(task).length ? `${matesAtWork(task).length + 1} agents` : step.who}${state.model ? ` (${modelWords(state.model)})` : ''}${state.waiting ? ', which waits for you in its terminal' : ''}`;
      case 'ready':
      case 'paused': {
        if (openQuestionsOf(task).length) return openQuestions(task);
        const wait = waitsFor(task, store.tasksInPlay(), limits, Date.now());
        return wait ? `${step.name} waits for ${wait}` : `${step.name} starts next`;
      }
      case 'your-turn':
        return 'ready for you to check';
      case 'remarks':
        return `${step.name} passed, but found something to fix first. The user chooses on the page`;
      case 'needs-you':
        return `stopped at ${step.name}, it needs you: ${state.why}`;
      case 'away':
        return `${state.says}${task.pullRequest ? `: ${task.pullRequest.url}` : ''}`;
      case 'done': {
        const landing = landingOf(task.loop);
        if (!landing) return `done. Merge ${branchOf(task.id)} yourself if you did not yet`;
        return `${lower(doneWords(task))}${task.pullRequest ? `: ${task.pullRequest.url}` : ''}`;
      }
      case 'abandoned':
        return `abandoned: ${state.why}`;
      default:
        return state satisfies never;
    }
  }

  /** `forRivals` is the same for the other attempts of its contest. */
  async function change(task: Task, event: TaskEvent, said: string, forRivals: { id: number; event: TaskEvent }[] = []): Promise<string> {
    const changes = apply(task, event, Date.now()) !== task;
    const after = store.recordAll([{ id: task.id, event }, ...forRivals]);
    if ((task.state.kind === 'running' && after.state.kind !== 'running') || (matesAtWork(task).length && !isOpen(after))) await stopWork(task);
    return `${changes ? said : 'Nothing changed.'} Task ${task.id}: ${where(after)}.`;
  }

  function changeLinks(args: string[], example: string, eventOf: (after: string[]) => TaskEvent): Promise<string> {
    const { values: { after }, positionals } = parseArgs({ args, allowPositionals: true, options: { after: texts } });
    if (!after) throw new NotAllowed(`Say which task comes first: ${example}`);
    const task = taskFrom(positionals[0]);
    const event = eventOf(after);
    return change(task, event, 'Saved.', rivalsOf(task).map(({ id }) => ({ id, event })));
  }

  /** A task can wait for one that merges into another branch, but it does not get that work. */
  async function workLeftOut(task: Task, links: Link[]): Promise<string[]> {
    const others = links.map((link) => store.task(link.task)).filter((other) => other.project === task.project);
    if (!others.length) return [];
    const [mine, ...theirs] = await Promise.all([task, ...others].map(targetOf));
    return others.flatMap(({ id }, i) => (theirs[i] === mine ? []
      : `Task ${id} merges into ${theirs[i]} and task ${task.id} into ${mine}. So the work of task ${id} will not be in task ${task.id}, unless somebody brings it to ${mine}.`));
  }

  /** What a loop on auto gets, unless you choose another limit on the page of its task. It always has one. */
  const autoLimit = () => `${amount(tokens.limitOf({ loop: { rounds: 'auto' } })!)} weighted tokens`;

  function loopWords(rounds: Rounds): string {
    if (rounds !== 'auto') return `It works in a loop of up to ${rounds} ${rounds === 1 ? 'round' : 'rounds'}. The user looks when the goal is reached, or when it needs them.`;
    return `It works in a loop on auto, round after round. The user looks when the goal is reached, or when it needs them. Its limit is ${autoLimit()}. Over it, the task stops before its next step and asks the user.`;
  }

  function startedContest(task: Task): string[] {
    const all = store.attemptsOf(task.id);
    return [
      `It is a contest of ${all.length} attempts that don't see each other. Together they count as one task:`,
      ...all.map(({ id, contest, place }) => `- Attempt ${contest!.letter} is task ${id}${place.kind === 'copy' ? ` in ${place.folder}` : ''}. Its way: ${contest!.way}`),
      `The agents do all the work, and this chat does none of it. The user looks at all of them side by side and picks one. The others end then, and their folders and branches stay.`,
      'An attempt whose plan changes the database stops, because only one may do that, alone. The page then says so.',
    ];
  }

  /** People say the name on the page, or the name of the file. */
  function teamId(wanted: string): string {
    const teams = readTeamFiles(home);
    const found = teams.find(({ id }) => id === wanted) ?? teams.find(({ team }) => team?.name.toLowerCase() === wanted.trim().toLowerCase());
    if (!found) throw new NotAllowed(`There is no team "${wanted}". The teams are ${teams.map(({ id }) => id).join(', ')}`);
    return found.id;
  }

  const commands: Record<string, (args: string[], call: Call) => Promise<string> | string> = {
    async start(args, call) {
      const { rest: words, count: attempts } = takeContest(args);
      const { rest, count: swarm } = takeSwarm(words);
      const { values, positionals } = parseArgs({
        args: rest, allowPositionals: true, options: { way: texts, decision: texts, part: texts, after: texts, quick: flag, loop: text, team: text, project: text, into: text, handover: text, leave: flag },
      });
      const title = positionals.join(' ').trim();
      if (!title) throw new NotAllowed('Give the task a title: lgtm start "title"');
      const ways = values.way?.map((way) => way.trim()) ?? [];
      if (attempts === null && ways.length) throw new NotAllowed('Nothing started. --way says how one attempt of a contest works, so use it together with --contest');
      if (attempts !== null && (values.quick || (values.loop !== undefined && values.loop.trim().toLowerCase() !== 'off'))) {
        throw new NotAllowed(`Nothing started. Use --contest or ${values.quick ? '--quick' : '--loop'}, not both. ${values.quick ? 'In a contest each attempt plans for itself, and quick has no plan' : 'A contest with rounds would cost the tokens of several loops'}`);
      }
      if (attempts !== null && ways.length > attempts) throw new NotAllowed(`Nothing started. There are ${ways.length} ways for ${attempts} attempts. Give --way once for each attempt, and leave out what should stay as usual`);
      if (swarm !== null && attempts !== null) throw new NotAllowed('Nothing started. Use --swarm or --contest, not both. The attempts of a contest already work side by side, and each of them with a swarm would be too many agents');
      if (swarm !== null && values.quick) throw new NotAllowed('Nothing started. Use --swarm or --quick, not both. Quick has no plan, and only a plan can say which parts are far enough apart');
      const handover = values.handover?.trim();
      if (!handover) throw new NotAllowed(`Nothing started. Add --handover "text" with what this chat knows and the decisions don't say: ${WHAT_BELONGS_IN}. Plan and Do get it. It stays in the database of lgtm, in no file and no commit`);
      const chat = await post.callerOf(call);
      if (!chat || isOurs(chat.id)) throw new NotAllowed('Start a task from a Claude chat of yours, so lgtm can wake it');
      // Before findProject, which can save a new project.
      const after = (values.after ?? []).map(readLink);
      const folder = values.project ?? call.cwd;
      const from = await startFrom(folder, { leave: !!values.leave, ...(values.into !== undefined && { into: values.into }) });

      const { id: projectId, project, isNew } = await findProject(folder);
      const known = store.openTasks().find((task) => task.project === projectId && task.title === title);
      if (known) return `Nothing changed. Task ${known.id} has this title already: ${where(known)}.`;

      const decisions = (values.decision ?? []).map(readDecision);
      const team = readTeam(home, values.team ? teamId(values.team) : project.team);
      const rounds = readRounds(values.loop, !!values.quick || attempts !== null, team);
      const parts = (values.part ?? []).map((part, i) => readPart(part, i, decisions.length));
      if (attempts !== null && parts.some(({ changesDatabase }) => changesDatabase)) throw new NotAllowed('Nothing started. A part changes the database, and attempts can not do that side by side. Start it without --contest');
      const problem = rounds === null ? null : loopedProblem(team);
      if (problem) throw new NotAllowed(`Nothing started. The team ${team.name} can't work in a loop: ${problem}`);
      const unfit = swarm === null ? null : swarmProblem(team);
      if (unfit) throw new NotAllowed(`Nothing started. The team ${team.name} can't work as a swarm: ${unfit}`);
      const loop = values.quick ? quick(team) : attempts !== null ? contested(team) : rounds === null ? { adviser: team.adviser, steps: team.steps } : looped(team, rounds);
      const needsBuilder = (rounds !== null || attempts !== null || swarm !== null) && (swarm === null ? loop : withSwarm(loop, { most: swarm }).loop).steps.some(({ who }) => who === BUILDER);
      if (needsBuilder && !isInstalled(BUILDER, project.folder)) {
        throw new NotAllowed(`Nothing started. In a ${attempts !== null ? 'contest' : rounds !== null ? 'loop' : 'swarm'} the agent ${BUILDER} does the work of this chat, and Claude does not find it. Copy ${templateOf(BUILDER)} to .claude/agents in your user folder, and then start the task again`);
      }
      const isJudged = decisions.some(({ judge }) => judge);
      if (isJudged && rounds === null) throw new NotAllowed('Nothing started. Only a loop has an agent that judges. Without a loop the user looks at every decision anyway, so leave out "judge |"');
      if (isJudged) checkJudge(project.folder, 'Nothing started.');
      const { into, main, leaves, numbered } = from;
      store.tasksUpTo(numbered);
      const id = store.nextId();
      const usual = landingFor(project);
      const landing = landingFor(project, into === main);
      const places: { place: Place }[] = [];
      for (let i = 0; i < (attempts ?? 1); i++) places.push({ place: await choosePlace({ id: id + i, projectFolder: project.folder }, places) });
      const task = store.create({
        project: projectId,
        team: team.name,
        title,
        handover,
        target: into,
        decisions,
        parts,
        after,
        loop: withMerge(isJudged ? withJudge(loop) : loop, landing),
        chat,
        place: places[0]!.place,
        ...(swarm !== null && { mostAgents: swarm }),
        ...(attempts !== null && { attempts: places.map(({ place }, i) => ({ place, way: ways[i] ?? '' })) }),
        projectFolder: project.folder,
      });
      const isQueued = task.state.kind === 'queued';
      const full = isQueued && projectIsFull(projectId, store.tasksInPlay(), limits);
      const chosen = await models.all(task);
      const modelOf = (step: string) => {
        const auto = chosen.find((one) => one.step === step)?.auto;
        return auto ? ` (${modelWords(auto)})` : '';
      };
      return [
        isQueued
          ? `Task ${task.id} did not start yet. It is ${where(task)}.`
          : `Task ${task.id} started in ${project.name}${isNew ? ', a new project for lgtm' : ''}: ${where(task)}.`,
        full ? `${full}. You can put the queue in another order on the page Queue.` : '',
        `Merges into ${into}.`,
        landing?.kind !== usual?.kind
          ? `${into} is not the main branch, so lgtm merges this task on this computer and pushes nothing, whatever the project's merge strategy says.${main ? '' : ` If it is the main branch, run "git remote set-head origin ${into}" before you start the next task.`}`
          : '',
        ...(await workLeftOut(task, after)),
        leaves.length ? `Not in this task, because it is in no commit: ${namedFiles(leaves)}.` : '',
        rounds === null ? '' : loopWords(rounds),
        swarm === null ? '' : `It may work as a swarm of up to ${swarm} agents. After the plan lgtm looks whether the parts are far enough apart. If they are, several agents do ${workStep(task.loop)!.name} at the same time, and otherwise one does it. This chat does none of it, and the page says which and why. The user can turn it off there until that step begins.`,
        ...(task.contest ? startedContest(task) : []),
        `Steps: ${task.loop.steps.map((step) => `${step.name}${modelOf(step.id)}`).join(', ')}.`,
        isNew ? `Checks: ${project.checks.map((check) => check.name).join(', ') || 'none found'}. They are in ${join(home, 'projects', `${projectId}.yaml`)}.` : '',
        isNew ? MERGES[project.merge] : '',
        isNew && findEnvFiles(project.folder).length ? ENV_FILES[project.env_files] : '',
        task.place.kind === 'copy' && !task.contest ? `It works in a copy of its own: ${task.place.folder}` : '',
        'lgtm wakes this chat when there is something to do here.',
        knownText(knownFor(task)),
      ].filter(Boolean).join('\n');
    },

    async link(args) {
      let links: Link[] = [];
      const said = await changeLinks(args, linkCommand(5, 3), (after) => ({ kind: 'linked', after: (links = after.map(readLink)) }));
      return [said, ...(await workLeftOut(taskFrom(args.find((arg) => /^\d+$/.test(arg))), links))].join('\n');
    },
    /** The page shows a contest under one number, and the task can wait for another of its attempts. */
    unlink: (args) => changeLinks(args, 'lgtm unlink 5 --after 3', (after) => ({ kind: 'unlinked', after: after.map((id) => store.task(readId(id, '--after 3'))).flatMap(({ id, contest }) => (contest && isUndecided({ contest }) ? attemptIds(contest) : [id])) })),

    async decide(input, call) {
      const isOnly = input.includes('--only');
      const args = input.filter((arg) => arg !== '--only');
      // Without a number it answers the question that the chat itself asked with lgtm ask.
      const bare = args.findIndex((arg, i) => arg === '--answer' && !/^\d+$/.test(args[i + 1] ?? ''));
      const { words: rest, number: under } = takeNumber(bare < 0 ? args : args.toSpliced(bare, 1), '--under', 'an earlier decision');
      const { words: [id, ...words], number: question } = takeNumber(rest, '--answer', "the agent's question");
      if (bare >= 0 && /^(?:#|no\.?|question)\s*\d+$/i.test(args[bare + 1] ?? '')) throw new NotAllowed(`Nothing was saved. Give the number of the agent's question alone: --answer ${/\d+/.exec(args[bare + 1]!)![0]}`);
      const decision = words.join(' ').trim();
      if (!decision) throw new NotAllowed('Say what was decided: lgtm decide 3 "text"');
      const said = { ...readMarks(decision), ...(under !== undefined && { under }) };
      // A goal would count as reached without proof when the agent that works on it could say what needs none.
      const isQuestionOpen = taskFrom(id).question !== undefined;
      if (said.mine || said.judge || bare >= 0 || isQuestionOpen) {
        if (await isOurAgent(call)) {
          const why = isQuestionOpen ? "the user's chat waits for an answer, which a decision would close" : 'only the user can say what needs no proof or who judges it';
          throw new NotAllowed(`Nothing was saved. lgtm started you for one step, and ${why}. To ask the user, end your turn with the line that the brief names`);
        }
      }
      if (said.judge && taskFrom(id).loop.rounds !== undefined) checkJudge(taskFrom(id).place.folder, 'Nothing was saved.');
      const task = await movesTo(taskFrom(id), call);
      const event = question !== undefined ? { kind: 'answered' as const, question, ...said } : { kind: 'decided' as const, ...said, ...(bare >= 0 && { answers: true as const }) };
      // All attempts need the same facts, but what one of their agents writes down is its own.
      const rivals = isOnly || (isUndecided(task) && (await isOurAgent(call))) ? [] : rivalsOf(task);
      const isNoAnswer = question === undefined && openQuestionsOf(task).length > 0 && task.question === undefined;
      const unheard = unheardWords(rivals.map((one) => ({ letter: one.contest!.letter, state: one.state.kind })));
      const also = rivals.length ? ` Also for ${rivals.map((one) => `attempt ${one.contest!.letter}`).join(' and ')}.${unheard && ` ${unheard}`}` : '';
      return change(task, event, `${isNoAnswer ? 'Saved as a decision, and not as an answer to the agent.' : 'Saved.'}${also}`, rivals.map((one) => ({ id: one.id, event: alsoDecided(task, event, one) })));
    },

    async ask(args, call) {
      const { values, positionals: [id, ...words] } = parseArgs({ args, allowPositionals: true, options: { option: texts } });
      const question = words.join(' ').trim();
      if (!question) throw new NotAllowed('Write the question: lgtm ask 3 "question"');
      if (isUndecided(taskFrom(id))) throw new NotAllowed(`Nothing was saved. Task ${Number(id)} is an attempt of a contest, and its agent asks the user itself. Ask here, and save the answer with lgtm decide ${Number(id)} "text"`);
      // Else the answer would go to the chat of the user.
      const lane = laneWith(taskFrom(id), (await post.callerOf(call))?.id);
      if (lane && isMaker(lane.loop, lane.step)) {
        throw new NotAllowed('Nothing was saved. lgtm started you for one step, so end your turn with the line that the brief names: LGTM: asks - the question');
      }
      const options = [...new Set(values.option?.map((one) => one.trim()).filter(Boolean))];
      return change(await movesTo(taskFrom(id), call), { kind: 'asked', question, ...(options.length && { options }) }, 'Saved. Ask the user here too. They can also answer on the page, and lgtm then wakes this chat.');
    },

    part(args) {
      const { values, positionals: [id, number = ''] } = parseArgs({ args, allowPositionals: true, options: { done: flag } });
      if (!/^\d+$/.test(number)) throw new NotAllowed('Give the number of the part: lgtm part 3 2, and lgtm part 3 2 --done when it is finished');
      return change(taskFrom(id), { kind: 'part-worked', part: Number(number), done: !!values.done }, 'Saved.');
    },

    async done(args, call) {
      const { values, positionals } = parseArgs({
        args, allowPositionals: true, options: { run: text, why: text, proof: texts, shows: texts, 'not-done': texts, leave: flag, failed: flag },
      });
      const task = taskFrom(positionals[0]);
      const run = Number(values.run);
      if (!Number.isInteger(run) || !values.why?.trim()) throw new NotAllowed('Give --run and --why, as "lgtm history" shows them');
      const isNow = task.state.kind === 'running' && task.state.run === run;
      if (isNow && stepOf(task).who !== MAIN) {
        throw new NotAllowed(`${stepOf(task).name} is the work of ${stepOf(task).who}, not of this terminal`);
      }
      const { shows, problems } = readShows(values.shows ?? [], task.decisions);
      // Work that failed may come without its pictures.
      if (problems.length && !values.failed) throw new NotAllowed(`Nothing was saved. ${problems.join('\n')}`);
      const lines = values['not-done'] ?? [];
      const wrong = wrongPart(lines, task.parts);
      if (wrong !== null) throw new NotAllowed(`Nothing was saved. Task ${task.id} has no part ${wrong}, so --not-done can't be about it`);
      const notDone = readNotDone(lines, task.parts);
      if (isNow && !values.failed && !notDone) {
        throw new NotAllowed(`Nothing was saved. Say what you did not do, and run the same command again with one of these:
--not-done nothing
--not-done "what you left out, and why"${task.parts.length ? '\n--not-done "1 | why", when it is about part 1' : ''}`);
      }
      const files = isNow && !values.failed && landingOf(task.loop) ? await leftOut(task).catch(() => []) : [];
      const named = namedFiles(files);
      if (files.length && !values.leave) {
        throw new NotAllowed(`Nothing was saved. These files are in no commit on ${branchOf(task.id)}, so they would not be merged: ${named}. Commit what belongs to this task and run the command again, or add --leave to leave them out`);
      }
      await movesTo(task, call);
      if (isNow && isCheckedNext(task.loop, task.step)) {
        store.record(task.id, { kind: 'shows-set', shows });
      }
      const outcome = { run, why: values.why, proof: values.proof ?? [] };
      const saved = await change(task, values.failed ? { kind: 'failed', ...outcome } : { kind: 'passed', ...outcome, notDone }, 'Saved.');
      return files.length ? `${saved}\nLeft out of the merge: ${named}` : saved;
    },

    /** Your own word for which chat works on the task, for when lgtm can't tell. */
    async here(args, call) {
      const task = taskFrom(args[0]);
      if (!isOpen(task)) throw new NotAllowed(`Nothing changed. Task ${task.id} has ended: ${where(task)}`);
      const chat = await post.callerOf(call);
      if (!chat || isOurs(chat.id)) throw new NotAllowed('Nothing changed. lgtm sees no Claude chat here. Let the chat that works on the task run this');
      store.setChat(task.id, chat);
      if (task.message && task.message.readAt === undefined) store.told(task.id, task.message);
      return `lgtm tells this chat from now on.\n\n${await commands.history!([String(task.id)], call)}`;
    },

    async history(args, call) {
      const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { all: flag, whole: flag, line: text } });
      const task = taskFrom(positionals[0]);
      if (!values.line) await hasRead(task, call);
      const history = store.history(task.id);
      if (values.line) {
        const line = store.lessons.withLines(task).lines.find(({ id }) => String(id) === values.line);
        if (!line) throw new NotAllowed(`Task ${task.id} has no line ${values.line}`);
        return [line.what, line.why, ...line.proof].filter(Boolean).join('\n');
      }
      // What was cut for the agent of a step or for the adviser, whose texts have a limit.
      if (values.whole && task.state.kind === 'running' && stepOf(task).does === 'judge') return judgeBrief(task, store.evidence(task.id), undefined, Infinity);
      // Each agent of a swarm has a text of its own.
      const own = values.whole && teamAtWork(task) ? laneWith(task, (await post.callerOf(call))?.id) : undefined;
      if (own) return brief(own, history, knownFor(task), [], null, Infinity);
      if (values.whole) return task.state.kind === 'running' ? brief(task, history, knownFor(task), [], null, Infinity) : history.map(({ what, why, proof }) => [what, why, ...proof].filter(Boolean).join('\n')).join('\n\n');
      if (values.all) return `Task ${task.id}: ${task.title}\n${historyText(history, Infinity)}`;
      if (task.state.kind === 'running' && stepOf(task).who === MAIN) {
        const known = knownFor(task);
        store.lessons.given({ task: task.id, run: task.state.run, step: task.step }, known.lessons);
        return brief(task, history, known);
      }
      const round = roundOf(task);
      const evidence = store.evidence(task.id);
      const decided = decisionsText(task);
      const judged = evidence ? judge(task.decisions, evidence, await versionOf(task.place.folder), task.judged) : [];
      const proof = judged.map(({ verdict, outOfDate, shows, ruling }, i) => {
        const by = [...(ruling ? [`an agent says: ${ruling.says}`] : []), ...shows.map(({ what, note }) => (note ? `${what}: ${note}` : what))].join('; ');
        return `${i + 1}. ${decided[i]}: ${verdict}${outOfDate ? ', out of date' : ''}${by ? ` (${by})` : ''}`;
      });
      const advice = task.advice?.kind === 'given' ? [`The adviser says:\n${task.advice.text}`] : [];
      const inContest = task.contest && !(isUndecided(task) && (await isOurAgent(call))) ? [contestWords({ id: task.id, contest: task.contest })] : [];
      return [`Task ${task.id}: ${task.title}`, ...inContest, `Now: ${where(task)}`, ...(round ? [roundTitle(round)] : []), ...roundLines(task), ...(evidence ? proof : decided.map((text, i) => `${i + 1}. ${text}`)), historyText(history), ...advice].join('\n');
    },

    async retry(args, call) {
      const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { why: text } });
      const found = taskFrom(positionals[0]);
      if (found.state.kind === 'away' && !values.why) throw new NotAllowed(`Nothing changed. The work of task ${found.id} is at origin, and lgtm looks there by itself. To send it back, say what should be different: --why "text"`);
      if (found.state.kind !== 'needs-you' && found.state.kind !== 'away') return `Nothing changed. Task ${found.id}: ${where(found)}.`;
      const task = await movesTo(found, call);
      return change(task, tryAgain(task, values.why ?? ''), found.state.kind === 'away' ? 'Sent back.' : found.state.over ? `One more step may start, although ${found.state.over.uncounted ? "lgtm can't count the tokens" : 'the task is over its limit of tokens'}.` : 'Trying again.');
    },

    async abandon(args, call) {
      const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { why: text } });
      const task = taskFrom(positionals[0]);
      if (task.state.kind === 'abandoned') return `Nothing changed. Task ${task.id} is already abandoned.`;
      if (isUndecided(task) && (await isOurAgent(call))) throw new NotAllowed('Nothing changed. lgtm started you for one step, and only the user ends an attempt of a contest');
      if (!values.why?.trim()) throw new NotAllowed('Say why, so the history keeps the reason: --why "text"');
      return change(task, { kind: 'abandoned', why: values.why }, task.state.kind === 'queued' ? 'Removed from the queue.' : `Abandoned. Its branch and folder are kept.${teamAtWork(task) ? ' The folders of its other agents go, and a branch of theirs stays when it has work that was not joined.' : ''}`);
    },

    async remove(args) {
      const task = taskFrom(args[0]);
      if (isOpen(task)) throw new NotAllowed(`Task ${task.id} is still open: ${where(task)}`);
      if (task.place.kind === 'none') return `Task ${task.id} never left the queue, so it has no folder to remove.`;
      if (task.place.kind === 'normal') return `Task ${task.id} used your normal folder, so there is nothing to remove.`;
      const others = (teamOf(task)?.mates ?? []).filter(({ place }) => place.kind === 'copy' && existsSync(place.folder));
      try {
        for (const { place } of others) await removeCopy({ ...task, place });
        await removeCopy(task);
      } catch (error) {
        throw new NotAllowed((error as Error).message);
      }
      return `The folder ${task.place.folder} is gone${others.length ? `, and so ${others.length === 1 ? 'is the one of another agent' : `are ${others.length} of other agents`}` : ''}. Its branch ${task.place.branch} is kept.`;
    },

    advice(args) {
      const task = taskFrom(args[0]);
      const asked = askAdviser(task.id);
      return asked === task || task.advice?.kind === 'asked' ? 'The adviser is already thinking about it.' : `Asked. The answer appears beside task ${task.id} on the page.`;
    },

    learn: () => readTasks(),

    limit: () => `A loop on auto stops and asks the user when it is over ${autoLimit()}.`,

    async ports() {
      const rows = await Promise.all(
        store.openTasks().flatMap((task) => lanesOf(task).filter(({ mate, placeReady }) => mate === undefined || placeReady)).map(async ({ id, title, place, mate }) => {
          const head = `${id}  ${title}${mate === undefined ? '' : `, agent ${mate}`}`;
          if (place.kind === 'none') return `${head}\n   in the queue, so it has no address or folder yet`;
          if (place.kind === 'normal') return `${head}\n   your normal address and ports\n   ${place.folder}`;
          const free = await Promise.all(Array.from({ length: 10 }, (_, i) => portIsFree(place.firstPort + i)));
          const running = free.flatMap((isFree, i) => (isFree ? [] : [place.firstPort + i]));
          const site = running.length ? `running on ${running.join(', ')}` : 'not running';
          return `${head}\n   http://${place.address}:${place.firstPort}  ${site}\n   ${place.folder}`;
        }),
      );
      return rows.join('\n') || 'No open tasks';
    },
  };

  return async (call: Call): Promise<string> => {
    const [name = 'help', ...args] = call.args;
    const command = Object.hasOwn(commands, name) ? commands[name] : undefined;
    if (!command) return USAGE;
    try {
      return await command(args, call);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code ?? '';
      if (code.startsWith('ERR_PARSE_ARGS')) throw new NotAllowed(`${(error as Error).message}\n\n${USAGE}`);
      throw error;
    }
  };
}

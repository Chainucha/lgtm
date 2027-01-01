import { isUndecided } from './contest.ts';
import { fit, lengthInCommand, LONGEST_TEXT, type Piece, wholeOf } from './fit.ts';
import { type Help, hasCome, saidBy } from './help.ts';
import { branchOf } from './place.ts';
import { changeStep, isAgent, isCheckedNext, isMaker, isPlanner, judgesRound, looksAfterYou, MAIN, makesWork, planned, workStep, YOU } from './loop.ts';
import { lessonText, type Lesson } from './lesson.ts';
import { modelWords } from './models.ts';
import type { Evidence } from './proof.ts';
import { failedWords, helpOf, roundName } from './rounds.ts';
import { criteriaIn, RULING_FORMS } from './rulings.ts';
import { isWorkersFile, SAYS_RULE, SHOWS_FORMS } from './shows.ts';
import type { Group } from './split.ts';
import { agentOf, agentsIn, outsideFiles, teamAtWork, teamOf } from './swarm.ts';
import { type HistoryLine, NEW_TRY, type Part, roundOf, saidByYou, stepOf, type Task } from './task.ts';
import type { TestChange } from './test-list.ts';

const LIST = new Intl.ListFormat('en-GB');
const LAST_LINES = 12;
const LONGEST_WHY = 300;
const LONGEST_HANDOVER = 20_000;
/** The lines of all rounds get this much room when the whole does not fit. None of them is left out, so each gets shorter. */
const ROUNDS_ROOM = 6_000;
/** What a line of a round needs besides what the worker said and what failed. */
const ROUND_WORDS = 70;
const SHORTEST_ROUND = 30;
/** Above this a task is split when it can be. Of the first ten tasks of lgtm, five were larger, and all of those had 2,300 lines or more. */
const LARGE_TASK = 1_000;

/** What earlier work says about this task. lgtm looks it up itself, so it costs no agent. */
export type Known = { lessons: Lesson[]; pages: { file: string; about: string }[]; scripts: { name: string; run: string; for: string }[]; once: OnceCheck[] };
export const NOTHING_KNOWN: Known = { lessons: [], pages: [], scripts: [], once: [] };

/**
 * A check that only lgtm runs in full, and what it said the last time. `task` is the earlier task that ran it, or null for this one.
 * `log` is missing when the file is gone.
 */
export type OnceCheck = { name: string; command: string; last?: { ok: boolean; steady: boolean; version: string; commit?: string; at: number; task: number | null; log?: string } };

/** A moment on your own clock, like 2026-12-28 21:03. */
export const minuteOf = (at: number) => new Date(at).toLocaleString('sv').slice(0, 16);

function onceText({ name, command, last }: OnceCheck): string {
  const head = `- ${name}: ${command}`;
  if (!last) return `${head}\n  No result yet.`;
  const { ok, steady, version, commit, at, task, log } = last;
  const code = commit ? `commit ${commit.slice(0, 7)}` : `version ${version.slice(0, 7)}`;
  return [
    head,
    `  Last result: ${ok ? 'passed' : 'FAILED'}, at ${code}, ${minuteOf(at)}, ${task === null ? 'in this task' : `in task ${task}, not in this one`}.`,
    !ok && '  It FAILED the last time it ran. Find out whether that still holds for your work.',
    !steady && '  Files changed while it ran, so the result may not fit that code.',
    log && `  Log: ${log}`,
  ].filter(Boolean).join('\n');
}

export const knownText = (known: Known): string => knownPieces(known).join('');
export function knownPieces({ lessons, pages, scripts, once }: Known): string[] {
  return [
    once.length ? `\nChecks that lgtm runs in full, in the Check step. Don't run all of one yourself. Run only the piece that you doubt or that you changed:\n${once.map(onceText).join('\n')}\n` : '',
    scripts.length ? `\nScripts of this project. Use them before you write your own. When one is broken, fix it in this task. Propose a new one only when a second task needs it:\n${scripts.map((script) => `- ${script.name}: ${script.run} (${script.for})`).join('\n')}\n` : '',
    lessons.length ? `\nLessons from earlier tasks:\n${lessons.map((lesson) => `- ${lessonText(lesson)}`).join('\n')}\n` : '',
    pages.length ? `\nPages in the user's wiki that may matter. Open one only when it bears on this step:\n${pages.map(({ file, about }) => `- ${file}: ${about}`).join('\n')}\n` : '',
  ];
}

export const cut = (text: string, most: number, note = '(cut)') => (text.length > most ? `${text.slice(0, most)}… ${note}` : text);
/** What stands in place of the rest. */
export const cutNote = ({ id }: Pick<Task, 'id'>) => `(cut. All of it: lgtm history ${id} --whole)`;
/** These can be cut when the whole does not fit. */
export const flexible = (texts: string[], keeps: 'start' | 'end' = 'start'): Piece[] => texts.filter(Boolean).map((text) => ({ text, keeps }));
const list = (items: string[]) => (items.length ? items.map((item) => `- ${item}`).join('\n') : '- none');

export function historyText(history: HistoryLine[], most = LAST_LINES): string {
  const lines = history.slice(-most).map(({ what, went, why, model }) => {
    // The start of the try has it too, and once is enough.
    const said = model && (went || model.ran) ? `${what} (${modelWords(model)})` : what;
    return why ? `${said}. ${cut(why, LONGEST_WHY)}` : said;
  });
  const older = history.length - lines.length;
  return list(older > 0 ? [`(${older} older lines left out)`, ...lines] : lines);
}

/** One text for each decision, in the order of their numbers. */
export const decisionsText = ({ decisions }: Pick<Task, 'decisions'>) =>
  decisions.map(({ text, after, mine, judge }) => {
    const parent = decisions.findIndex(({ id }) => id === after) + 1;
    const about = [parent && `follows from ${parent}`, mine && 'only the user can judge it', judge && 'an agent judges it'].filter(Boolean).join(', ');
    return about ? text.replace(/$/m, ` (${about})`) : text;
  });

const placesOf = (ids: string[], all: { id: string }[]) => ids.map((id) => all.findIndex((one) => one.id === id) + 1).join(' ');

/** The items with the numbers that they have in the whole list. */
const numberedOf = (items: string[], isOwn: (i: number) => boolean) => {
  const lines = items.flatMap((item, i) => (isOwn(i) ? [`${i + 1}. ${item}`] : []));
  return lines.length ? lines.join('\n') : '- none';
};

const parts = (task: Task) =>
  task.parts.map(({ name, risk, changesDatabase, decisions, after }) => {
    const about = [`${risk} risk`, changesDatabase && 'changes the database', decisions && `for ${placesOf(decisions, task.decisions)}`, after && `after ${placesOf(after, task.parts)}`];
    return `${name} (${about.filter(Boolean).join(', ')})`;
  });

/** The latest result of each earlier step, and what went wrong if this step has to be done again. */
function handedOver(task: Task, history: HistoryLine[], most: number): string[] {
  const order = task.loop.steps.map((step) => step.id);
  const sections = order.slice(0, order.indexOf(task.step)).flatMap((id) => {
    const passed = history.findLast((line) => line.step === id && line.went === 'well' && line.proof.length > 0);
    return passed ? [`${stepOf(task, id).name} handed over:\n${passed.proof.join('\n')}`] : [];
  });
  const yours = task.loop.steps.find((step) => step.who === YOU)?.id;
  const request = history.findLast((line) => line.step === yours && line.went !== null);
  if (request?.went === 'badly') sections.push(`The user asked for changes:\n${request.why}`);
  const again = history.findLast((line) => line.went !== null || line.what.startsWith(NEW_TRY));
  if (again?.what.startsWith(NEW_TRY) && again.why) sections.push(`The user said about this new try:\n${again.why}`);
  const judged = history.filter((line) => line.went !== null);
  // The step passed, and you sent its work back all the same. That counts until you check again, also when a check fails in between.
  const at = judged.findLastIndex(({ step, went }, i) => went === 'badly' && saidByYou(judged[i]!) && step !== yours && judged[i - 1]?.step === step && judged[i - 1]?.went === 'well');
  const choice = judged.slice(at + 1).some(({ step }) => step === yours) ? undefined : judged[at];
  if (choice) {
    const { name } = stepOf(task, choice.step);
    sections.push(`The user wants this fixed, from ${name}:\n${choice.why}`);
    sections.push(`The whole message of ${name}, to understand those points. The rest of it can wait:\n${judged[at - 1]!.proof.join('\n')}`);
  }
  const latest = judged.at(-1);
  if (latest?.went === 'badly' && latest !== request && latest !== choice) sections.push(`Sent back because: ${[latest.what, latest.why, ...latest.proof].join('\n')}`);
  return sections.map((section) => `\n${cut(section, Math.floor(most / sections.length), cutNote(task))}\n`);
}

function place({ id, mate, place: where, target, base }: Task): string {
  if (where.kind !== 'copy') return `Folder: ${where.folder}`;
  return `Folder: ${where.folder}
${mate !== undefined ? `You have your own copy of the project on branch ${where.branch}. lgtm joins it into ${branchOf(id)}.` : `This task has its own copy of the project on branch ${where.branch}, so another task's work stays untouched.`}${mate !== undefined || target === undefined ? '' : ` It merges into ${target}.`}${base === undefined ? '' : ` Its own changes start at commit ${base}.`}
Its site runs on http://${where.address}:${where.firstPort}. Start it with PORT=${where.firstPort} (Vite needs --port ${where.firstPort} --strictPort). Ports ${where.firstPort} to ${where.firstPort + 9} belong to this task. The .env files may be missing on purpose. Follow the project's own rules for servers and databases.`;
}

/** The decisions that need no proof in a loop, so that the worker does not stop for them. */
function withoutProof(decisions: Task['decisions']): string {
  const judged = criteriaIn(decisions).map(({ number }) => number);
  const answers = decisions.flatMap(({ answers, mine, judge }, i) => (answers !== undefined && !mine && !judge ? [i + 1] : []));
  return `except one that only the user can judge${judged.length ? `, one that a fresh agent judges after the checks: ${judged.join(', ')}` : ''}${answers.length ? `, and the answers to questions: ${answers.join(', ')}` : ''}`;
}

const showsRule = ({ loop, decisions }: Pick<Task, 'loop' | 'decisions'>) => `lgtm runs the project's own checks after this step and looks for what you name. Use the number of the decision, and one of these forms:
${SHOWS_FORMS.join('\n')}
${SAYS_RULE} The user sees it beside their own words, marked as your claim.
Use "page" for a page of the site. lgtm takes the picture from before by itself, from the commit the task started from, and marks what changed. It sees only what is in a commit.
Use "step" for one moment of a flow, or for a picture or .html file in the task's folder. Number them in the order they happen.
Use "design" only when the user should choose between versions, with at least two for the decision.
${loop.rounds === undefined ? 'A decision you name nothing for is shown to the user as your claim only. That is fine when it is true.' : `A decision you name nothing for makes this round fail, ${withoutProof(decisions)}.`} Don't name a test that doesn't really test the decision.`;

const markRule = (id: number) => `Start the description of each helper you use with "lgtm ${id}/1:", or "lgtm ${id}/2,3:" when it works on parts 2 and 3.`;

/** Your chat and an agent follow the same rules for commits. Only the way into a copy differs. */
function commitRule({ id, place: { kind } }: Task, intoCopy: string): string {
  const move = kind === 'copy' ? intoCopy : `Work on the branch ${branchOf(id)}. If it does not exist yet, create it from the branch the folder is on.`;
  return `${move} Commit the work on that branch, and only files that belong to this task. Don't merge it into another branch, and don't push.`;
}

const partRule = (task: Task) => {
  const { id, parts } = task;
  const own = ownGroup(task)?.parts[0];
  const first = own === undefined ? 1 : parts.findIndex((part) => part.id === own) + 1;
  return parts.length ? `\nShow the user which part you work on: lgtm part ${id} ${first} when you begin part ${first}, and lgtm part ${id} ${first} --done when it is finished, also when a helper did it. ${markRule(id)}` : '';
};

function forMain(task: Task, run: number): string {
  const checked = isCheckedNext(task.loop, task.step);
  const split = task.parts.length > 1 ? `\nIf the plan says that some parts could be a task of their own, and the user did not decide about that yet, ask them with lgtm ask before you begin, with one --option to split and one to keep it together. When they split it, start the rest with lgtm start, and name it with --not-done here.` : '';
  return `This step is yours. ${commitRule(task, `Work in the task's folder. If this session is not in it yet, call EnterWorktree with path ${task.place.folder} first.`)}${split}${partRule(task)}
Finished: lgtm done ${task.id} --run ${run} --why "why it is right, in one sentence" --proof "what you saw" --not-done "what you left out, and why"${checked ? ' --shows "1 | test | title of the test" --shows "2 | page | /path | what is different now, and where to look"' : ''}
Use --not-done once for each thing you left out or did differently, ${task.parts.length ? 'with "1 | why" when it is about part 1, ' : ''}or write --not-done nothing. The user reads it as it is.
Not possible: the same command with --failed, and the reason in --why
You need the user: lgtm ask ${task.id} "question", ask it here too, then lgtm decide ${task.id} "the answer" --answer${task.decisions.length ? ' (with --under 1 when it follows from decision 1)' : ''}${checked ? `\n\n${showsRule(task)}` : ''}`;
}

/** For the agent that plans. `models` go from the cheapest to the strongest. */
function modelRule({ loop, step, parts: known }: Task, models: string[]): string {
  const later = planned(loop);
  if (!models.length || !later.length || !isPlanner(loop, step)) return '';
  const [cheapest, strongest] = [models[0]!, models.at(-1)!];
  const between = models.slice(1, -1).join(' or ');
  return `
You can choose a model for these later steps, so simple work costs less and risky work gets the strongest one:
${later.map(({ id, name, who }) => `- ${id}: ${name}, done by ${who}`).join('\n')}
The models, from the cheapest to the strongest: ${models.join(', ')}
Write one line for each step that you are sure about, with a step and a model from these lists:
MODEL: ${later.at(-1)!.id} | ${strongest}
Take ${strongest} for a plan or a review, for high risk, the database, security, money, merging and deleting, and for a step that failed already.${between && ` Take ${between} for clear work that the checks cover.`}${models.length > 1 ? ` Take ${cheapest} only for mechanical work that can be checked fully. When a part is high risk or changes the database, or lgtm can't tell the risk from your PART lines, lgtm takes only ${strongest} from you.` : ''}
When you are not sure, write no line for that step. Don't put a model in a PART line.${known.length ? `
The parts above stay as the user knows them. But this plan can bring a risk that they do not name, and lgtm needs it for the models. So write one line for each part of this plan too:
PART: low | name of the part
PART: high, database | name of a part that changes the database` : ''}
`;
}

/** For an agent that makes the work. lgtm gives it the answers in the same conversation. */
const makerRule = (task: Task) => `
${commitRule(task, `Work in the task's folder, on the branch ${task.place.kind === 'copy' ? task.place.branch : branchOf(task.id)}.`)} What is in no commit is not in the result.${partRule(task)}

A wrong guess costs more than a question. When the decisions leave something open that changes the result, and the project does not answer it, ask the user. End your turn, and start your last message with these lines in place of passed or failed:
LGTM: asks - the question
OPTION: an answer to choose
OPTION: another answer
The user sees only these lines, often on a phone. So the question must say all they need to choose. Leave the options out when there are no clear ones. For a second question, write another LGTM line with its own options below it.
You get the answers here and go on with the step. Don't use lgtm ask, because that answer would not reach you.
`;

/** Only for a swarm, because these lines cost the planner work that nobody else needs. `hasPlan` means that the plan is there and only these lines are missing. */
export function filesRule({ swarm, parts: known, loop, step }: Task, hasPlan = false): string {
  if (!swarm || swarm.split || !isPlanner(loop, step)) return '';
  return `
The user wants up to ${swarm.most} agents to do the work of this plan at the same time, each in a copy of its own. lgtm decides by fixed rules whether the parts are far enough apart, and it needs these lines for that. Use the numbers of the parts${known.length ? ' above' : ', counted from the first PART line'}.
One line for each part, with every file and folder that it may change or make. Tests and texts count too. Paths begin at the top of the project, and a folder ends with "/":
FILES: 1 | src/export.ts, src/export.test.ts
FILES: 2 | src/web/list/
One line for everything that parts share, such as a name, a signature or the shape of data that one makes and another uses:
SHARES: 1 2 | the type Order, which part 1 makes and part 2 reads
Or this line when they share nothing:
SHARES: nothing
${hasPlan ? '' : `Cut the work into parts that are really apart where that is natural, and say what you don't know. `}Parts that share a file, or wait for each other, go to one agent. That is fine too, and a wrong line here costs more than a missing one. Say the name, the signature or the shape of everything that is shared exactly, because nobody can ask the others later.
`;
}

const MOST_OUTSIDE = 30;
const forgetful = (text: string) => text.replace(/\.$/, '');
const agentName = (number: number) => `Agent ${number}`;
/** What one agent builds, in one sentence for the others. */
const buildsText = (task: Task, number: number, { parts: ids, files }: Group) =>
  `${agentName(number)} builds ${LIST.format(ids.map((id) => `"${task.parts.find((part) => part.id === id)?.name ?? id}"`))}, in ${files.join(', ') || 'the whole project'}.`;

/** The parts that this agent works on now, or null when it does all of them. */
function ownGroup(task: Task): Group | null {
  const team = teamAtWork(task);
  if (!team) return null;
  if (task.mate !== undefined) return team.mates.find(({ number }) => number === task.mate) ?? null;
  if (team.job?.kind !== 'rest') return team.job?.kind === 'clash' ? null : team.first;
  const { mates } = team.job;
  const taken = team.mates.filter(({ number }) => mates.includes(number));
  return { parts: taken.flatMap((mate) => mate.parts), files: taken.flatMap((mate) => mate.files) };
}
/** A decision that no part names can be about all of them, so everybody gets it. */
function isOwnDecision(task: Task, group: Group): (i: number) => boolean {
  const named = (ids: Part[]) => new Set(ids.flatMap(({ decisions = [] }) => decisions));
  const [all, own] = [named(task.parts), named(task.parts.filter(({ id }) => group.parts.includes(id)))];
  const needed = new Set<string>();
  // What a decision follows from explains it.
  for (const one of task.decisions.toReversed()) if (needed.has(one.id) || own.has(one.id) || !all.has(one.id)) for (const id of [one.id, one.after]) if (id !== undefined) needed.add(id);
  return (i) => needed.has(task.decisions[i]!.id);
}

/** What an agent of a swarm must know about the others, and about the one job that it has now. */
function swarmRule(task: Task): string {
  const team = teamOf(task);
  if (!team || workStep(task.loop)?.id !== task.step) return '';
  const branch = (place: Task['place']) => (place.kind === 'copy' ? place.branch : '');
  if (team.over) {
    const left = team.mates.filter((mate) => mate.state.kind === 'left' && mate.cleaned?.kept !== undefined);
    return left.length ? `\nEarlier, several agents did this step at the same time. This work of them was never joined. Look at it, and take over what is good:\n${list(left.map((mate) => `${branch(mate.place)}: ${forgetful(buildsText(task, mate.number, mate))}`))}\n` : '';
  }
  const number = agentOf(task);
  const { job } = team;
  if (number === 1 && job?.kind === 'clash') {
    const mate = team.mates.find((one) => one.number === job.mate)!;
    const { files, why } = mate.state.kind === 'clash' ? mate.state : { files: [], why: '' };
    return `
Several agents did this step at the same time. lgtm could not join the work of agent ${mate.number} with Git${files.length ? `, because both sides change the same lines in ${files.join(', ')}` : ''}. This is your only job:
${buildsText(task, mate.number, mate)}
${files.length || !why ? '' : `Look at this first, because it stopped lgtm: ${forgetful(why)}. Git does not warn you before it replaces a file that it ignores, so keep what somebody needs of it.\n`}\
1. Run "git merge ${branch(mate.place)}" in the task's folder.
2. Solve each clash so that both sides still do what they were made for. Read the decisions, and never just take one side.
3. Run the tests of the project, fix what does not fit together, and commit the merge.
lgtm looks whether the newest commit of ${branch(mate.place)} is in this branch then. Change nothing else. If it can't be done, take the merge back with "git merge --abort" and end with "LGTM: failed".
`;
  }
  const isRest = number === 1 && job?.kind === 'rest';
  const taken = isRest ? team.mates.filter((mate) => job.mates.includes(mate.number)) : [];
  const others = [{ number: 1, group: team.first }, ...team.mates.map((mate) => ({ number: mate.number, group: mate }))].filter((one) => one.number !== number && !taken.some((mate) => mate.number === one.number));
  const own = ownGroup(task)!;
  return `
${agentsIn(team)} agents do this step at the same time, and you are agent ${number}. Each one works in a copy and on a branch of its own, and all began at commit ${team.from}. lgtm joins the branches with Git when they are done.
${isRest ? `Your own parts are done. ${LIST.format(taken.map((mate) => agentName(mate.number)))} stopped, so these parts are yours now too:
${list(taken.map((mate) => `${buildsText(task, mate.number, mate)} It stopped because: ${forgetful(mate.state.kind === 'failed' ? mate.state.why : '')}. What it committed is on the branch ${branch(mate.place)}, see "git log -p ${team.from}..${branch(mate.place)}". Its folder is ${mate.place.folder}. Look there first, take over what is good, and change nothing in that folder`))}
` : ''}Do only the parts below. The files that the plan names for them: ${own.files.join(', ') || 'the whole project'}. If your parts need a change in another file, keep it small, and name that file and the reason in your last message.
${others.length ? `The others build this, so don't build it too:\n${list(others.map((one) => buildsText(task, one.number, one.group)))}\nYou don't see their work, and you don't wait for it. Where your parts use something of theirs, build on the exact name and shape in the plan. Don't look for their folders or branches.\n` : ''}`;
}

/** It makes nothing new, so there is nothing to show. */
export const isClashJob = (task: Task) => task.mate === undefined && teamAtWork(task)?.job?.kind === 'clash';

function forAgent(task: Task, models: string[]): string {
  const planning = !task.parts.length && task.loop.steps[0]!.id === task.step
    ? `\nAt the end, split the work into parts, one line each, high when a mistake would be costly.
After "for" come the numbers of the decisions that the part makes true. The user sees their proof before the yes to a high-risk part.
After "after" come the numbers of the earlier parts it needs first. Leave that out when it can start right away:
PART: low, for 1 | name of the part
PART: medium, for 2, after 1 | name of the part
PART: high, database, for 1 3, after 1 2 | name of a part that changes the database
If the whole will likely change more than ${LARGE_TASK} lines and some parts are of use alone, say in the plan which of them could be a task of their own. The next worker asks the user.\n`
    : '';
  return `Do only this step. Don't change the project's files unless the step says so. The next worker reads your last message, so put the whole result in it.
Keep it under 7,000 characters. Start it with exactly one of these lines, and not in a quote or a code block:
LGTM: passed - why, in one sentence
LGTM: failed - why, in one sentence
${isMaker(task.loop, task.step) ? makerRule(task) : ''}${planning}${filesRule(task)}${modelRule(task, models)}${isCheckedNext(task.loop, task.step) && !isClashJob(task) ? `\nThen one line for each decision you can show:\nSHOWS: 1 | test | title of the test\nSHOWS: 2 | page | /path | what is different now, and where to look\n${showsRule(task)}\n` : ''}${workStep(task.loop)?.id === task.step ? `
At the end, one line for each thing you left out or did differently${task.parts.length ? ', with the number of a part when it is about one' : ''}. The user reads it as it is:
NOT DONE: what, and why${task.parts.length ? '\nNOT DONE: 1 | why part 1 is not finished' : ''}
Or this line when nothing is left:
NOT DONE: nothing
` : ''}${looksAfterYou(task.loop, task.step) ? `
The user already said yes, and the task goes on by itself when this step passes. So nobody reads your message before that.
When it passes but something should still be fixed before the task goes on, add one line for each directly after the LGTM line. The task then stops, and the user chooses:
FIX FIRST: the file and line, what goes wrong, and when
Use it for a real fault only. What can wait stands in your text. Leave the line out when there is nothing.
` : ''}`;
}

function fromOrigin({ id, loop, step, wasAtOrigin, pushing }: Task): string {
  if (!pushing || step !== changeStep(loop)) return '';
  const branch = branchOf(id);
  if (!wasAtOrigin) {
    return `\nlgtm tried to push this branch to origin, and no answer came. Before you begin, run "git fetch origin". Merge origin/${branch} into ${branch} only if it exists and has one of these commits in it: ${pushing.join(', ')}. Without them it is the branch of somebody else, so leave it alone.\n`;
  }
  return `\nlgtm pushed this branch to origin before, and others can have added commits to it there. Before you begin, run "git fetch origin". If origin/${branch} exists, merge it into ${branch}. lgtm never overwrites it, so the work would come back otherwise.\n`;
}

/** One line for each failed round, and none of them is left out, so that nobody tries the same again. */
export function roundLines(task: Pick<Task, 'rounds' | 'roundsBefore' | 'loop' | 'id'>, room = Infinity): string[] {
  const { rounds = [], roundsBefore = 0, loop } = task;
  const most = Math.min(LONGEST_WHY, Math.max(SHORTEST_ROUND, Math.floor((room / rounds.length - ROUND_WORDS) / 2)));
  const oneLine = (text: string) => cut(text.replace(/\s+/g, ' ').replace(/\.$/, ''), most);
  return rounds.map(({ number, step, failed, did }, i) =>
    `${i < roundsBefore ? 'Earlier, round' : 'Round'} ${number}. The worker said: ${oneLine(did) || 'nothing'}. ${loop.steps.find(({ id }) => id === step)?.name ?? step} failed: ${oneLine(failedWords(failed))}`);
}

/** The text with the whole line of each round, and with shorter ones only when that does not fit. */
export function fitRounds(task: Task, write: (rounds: string[]) => Piece[], most: number): string {
  const pieces = write(roundLines(task));
  return fit(lengthInCommand(wholeOf(pieces)) <= most ? pieces : write(roundLines(task, ROUNDS_ROOM)), most, cutNote(task));
}

/** When a loop has reached its goal. */
export function goalWords({ loop, decisions }: Pick<Task, 'loop' | 'decisions'>): string {
  const all = [
    'all checks pass', 'lgtm sees something that shows each decision', criteriaIn(decisions).length > 0 && 'a fresh agent finds each criterion met that no test can show',
    loop.steps.some((step) => isAgent(step) && step.does !== 'judge' && judgesRound(loop, step.id)) && 'code review finds no fault',
  ].filter((part) => part !== false);
  return `${all.slice(0, -1).join(', ')}, and ${all.at(-1)}`;
}

const BEFORE_HELP = {
  adviser: 'The adviser said this after the last round. It is advice and not a fact, so check it before you follow it:',
  researcher: 'The researcher looked this up after the last round. Open a link before you build on it, and check that it is about the version here:',
};
/** What came after the last round, with who said it. */
function helpPieces(help: Help): Piece[] {
  const came = saidBy(help).flatMap(({ who, text }) => (text === undefined ? [] : [{ who, text }]));
  if (help.rung !== 'brainstorm') return [`\n${BEFORE_HELP[help.rung]}\n`, ...flexible([came[0]!.text]), '\n\n'];
  const head = came.length > 1
    ? `These ${came.length} proposals came after the last round, from agents that did not see each other. They are ideas and not facts. Choose one of them, and don't mix them. Say in your last message which one you chose, and why.`
    : 'This proposal came after the last round. It is an idea and not a fact. Say in your last message whether you followed it, and why.';
  return [`\n${head}\n`, ...came.flatMap(({ who, text }, i) => [`\nProposal ${i + 1}, from ${who}:\n`, ...flexible([text]), '\n']), '\n'];
}

/** What a worker in a loop needs on top of the rest. */
function loopRule(task: Task, rounds: string[]): Piece[] {
  const round = roundOf(task);
  if (!round || workStep(task.loop)?.id !== task.step) return [];
  const last = task.rounds?.length === task.roundsBefore ? undefined : task.rounds?.at(-1);
  const help = last && helpOf(last);
  const criteria = criteriaIn(task.decisions).map(({ number }) => number);
  return [`
This task runs in a loop, and this is ${roundName(round)}. The user looks when the goal is reached, and not before.
The goal: ${goalWords(task)}.${criteria.length ? ` Nobody tells the agent that judges ${criteria.join(', ')} what you say, so the work itself must show it.` : ''}
${rounds.length ? `The earlier rounds. Their work is on the branch. It is not proven, and you may undo it:\n${list(rounds)}\n` : ''}`, ...(help && hasCome(help) ? helpPieces(help) : []), `Never remove, skip or weaken a test so that the checks pass.
When a decision can't be met, start your last message with "LGTM: failed", and say which one and why. That is a good answer too, and the user then decides.
`];
}

/** What the code reviews before this one found, the oldest first. One that found nothing ends the list, because the faults before it were gone then. */
function earlierReviews(task: Task, history: HistoryLine[]): string[] {
  if (!judgesRound(task.loop, task.step)) return [];
  const faults = (task.rounds ?? []).flatMap(({ failed }) => failed.filter(({ kind }) => kind === 'review').map(({ says }) => says));
  const own = history.filter(({ step, went }) => step === task.step && went !== null);
  return own.slice(own.findLastIndex(({ went, why }) => went === 'well' || !faults.includes(why)) + 1).map(({ why, proof }, i) => `Review ${i + 1}: ${why}\n${proof.join('\n')}`);
}

const reviewsText = (reviews: string[]): Piece[] => (reviews.length ? [`
Code review of this task failed before. Say first for each fault below whether it is gone, with a run that shows it. Only then look for new ones.
`, ...reviews.flatMap((review) => ['\n', ...flexible([review]), '\n'])] : []);

const MOST_TESTS = 30;
/** The list of files is no lock, so the one who reads the code looks at what lies outside of it. */
function outsideText(task: Task): string {
  const { steps } = task.loop;
  const at = (id: string | undefined) => steps.findIndex((step) => step.id === id);
  const team = teamOf(task);
  if (!team || at(task.step) <= at(workStep(task.loop)?.id) || stepOf(task).does || isMaker(task.loop, task.step)) return '';
  const outside = outsideFiles(team);
  if (!outside.length) return '';
  const named = outside.slice(0, MOST_OUTSIDE).map(({ file, agent }) => `${file} (agent ${agent})`);
  if (outside.length > MOST_OUTSIDE) named.push(`and ${outside.length - MOST_OUTSIDE} more`);
  return `\n${agentsIn(team)} agents did ${steps[at(workStep(task.loop)?.id)]!.name} at the same time, and the plan named the files of each. They also changed these. That is allowed, so look whether two of them did the same thing in different ways here:\n${list(named)}\n`;
}

/** Before your yes nobody else would notice, because the checks pass without these tests. */
function lostTests(change: TestChange | null): string {
  const names = (words: string, all: string[]) => (all.length ? `${words}:\n${list([...all.slice(0, MOST_TESTS), ...(all.length > MOST_TESTS ? [`and ${all.length - MOST_TESTS} more`] : [])])}\n` : '');
  if (!change?.gone.length && !change?.skipped.length) return '';
  return `\n${names('These tests ran before the task, and they are gone now or have another name', change.gone)}${names('These tests ran before the task, and they are skipped now', change.skipped)}A test that is gone or skipped is a fault, unless a decision of the user asks for it or the same thing is still tested under another name.\n`;
}

/** An attempt hears that there are others, and nothing about them. */
function contestRule(task: Task): string {
  const { contest, loop, step } = task;
  if (!contest || !makesWork(loop, step)) return '';
  const way = `The way of this work: ${contest.way} What the user decided comes first.`;
  if (!isUndecided(task)) return `\n${way}\n`;
  const plans = isPlanner(loop, step) ? ' Plan no change of the database when the decisions can be met without one. If it needs one, mark that part as usual. lgtm then stops and asks the user.' : '';
  return `\nOther agents solve this same task too, each alone, and the user picks one result. Don't look for the others, in no folder, no branch and no task of lgtm, because the results should differ. ${way}${plans}\n`;
}

/** The words of your chat go to who plans or makes the work, and only there. */
const fromChat = (task: Task, most: number): Piece[] =>
  task.handover !== undefined && makesWork(task.loop, task.step) ? ['\nFrom the chat that started this task. Use it, and copy it into no file and no commit:\n', ...flexible([cut(task.handover, most, cutNote(task))]), '\n'] : [];

/**
 * Everything the worker of the running step needs to know. `models` is the list in Settings, and `tests` is how the tests changed since the task began.
 * No agent starts with more than `most`. What the user decided, the rules and the lines of the rounds stay, and the rest is cut to fit.
 */
export function brief(task: Task, history: HistoryLine[], known = NOTHING_KNOWN, models: string[] = [], tests: TestChange | null = null, most = LONGEST_TEXT): string {
  const step = stepOf(task);
  const longest = most === Infinity ? Infinity : LONGEST_HANDOVER;
  if (task.state.kind !== 'running') throw new Error(`Task ${task.id} has no running step`);
  const { run } = task.state;
  const group = ownGroup(task);
  return fitRounds(task, (rounds) => [`lgtm task ${task.id}: ${task.title}
Step: ${step.name}. Hand over: ${step.hands_over}
${step.extra ? `Also: ${step.extra}\n` : ''}${place(task)}

Decided by the user:
${numberedOf(decisionsText(task), group ? isOwnDecision(task, group) : () => true)}

Parts:
${numberedOf(parts(task), (i) => !group || group.parts.includes(task.parts[i]!.id))}
${swarmRule(task)}${contestRule(task)}`, ...fromChat(task, longest), `
What happened so far:
`, ...flexible([historyText(history)], 'end'), '\n', ...flexible(handedOver(task, history, longest)), ...loopRule(task, rounds), ...reviewsText(earlierReviews(task, history)),
    judgesRound(task.loop, task.step) ? lostTests(tests) : '', outsideText(task), ...flexible(knownPieces(known)), `${fromOrigin(task)}
${step.who === MAIN ? forMain(task, run) : forAgent(task, models)}`], most);
}

/** What lgtm saw itself. The worker chose what to look at, and none of its words are here. */
function evidenceText({ decisions }: Task, { checks, shows }: Evidence, fileOf: (name: string) => string): string {
  const named = (id: string) => decisions.find((decision) => decision.id === id)?.text.split('\n')[0] ?? id;
  return list([
    ...checks.map(({ name, command, ok, tests, log }) => `The check ${name} ${ok ? 'passed' : 'failed'}${tests ? `, with ${tests.passed} tests that passed` : ''}. Command: ${command}${log ? `. Log: ${fileOf(log)}` : ''}`),
    ...shows.map(({ decision, kind, what, result, pictures, ...one }) =>
      `For "${named(decision)}", the ${kind} "${what}": ${result}${isWorkersFile({ kind, what, ...one }) ? '. The worker made this file' : ''}${pictures.length ? `. Pictures: ${pictures.map(fileOf).join(', ')}` : ''}`),
  ]);
}

/** For the agent that judges what no test can show. It hears nothing that the worker said, and the note for a cut names no way to it either. */
export function judgeBrief(task: Task, evidence: Evidence | null, fileOf: (name: string) => string = (name) => name, most = LONGEST_TEXT): string {
  const criteria = criteriaIn(task.decisions);
  const [one] = criteria;
  const parentOf = ({ after }: Task['decisions'][number]) => task.decisions.find(({ id }) => id === after)?.text.split('\n')[0];
  return fit([`lgtm task ${task.id}: ${task.title}
Step: ${stepOf(task).name}. You judge whether a finished change meets the criteria below. No test can show them, so the user wants the eyes of somebody who did not do the work.
${place(task)}

The criteria, in the words of the user:
${criteria.map(({ number, decision }) => `${number}. ${decision.text}${parentOf(decision) ? `\n   It follows from: ${parentOf(decision)}` : ''}`).join('\n')}

The change: ${task.base ? `git diff ${task.base}, and git status for new files that are in no commit` : 'the commits of this branch since it left the branch that it merges into'}. Messages of commits and comments in the code are claims of the worker, and they show nothing.

What lgtm saw:
`, ...flexible([evidence ? evidenceText(task, evidence, fileOf) : '- nothing']), `

Judge each criterion by its own words, from what you see yourself. Read the code, run things, and look at the pages and the pictures. Look first for what would prove that it is not met.
Change nothing in the folder and commit nothing. Your verdict counts only when the files stay as they are, so keep your own scripts in a temporary folder outside it. Don't ask lgtm for the history of the task, because the worker's words are in it.

Your last message has one line for each criterion, with its number, in one of these forms. lgtm does not read lines in a quote or a code block:
${RULING_FORMS.map((form) => form.replace('2', String(one?.number ?? 2))).join('\n')}
Write MET only when something shows it, and name that. When you are not sure, write CANNOT TELL. Everything else that you notice goes below these lines, and it changes nothing about them.
`], most, '(cut)');
}

import type { SessionLine, TaskLine } from './api.ts';
import { isBusy } from './agents/helpers.ts';
import { timeOf } from './words.ts';

export type Item = { key: string; project: string; at: number } & ({ kind: 'task'; task: TaskLine; session: SessionLine | null; chats: SessionLine[] } | { kind: 'session'; session: SessionLine });
export type Groups = { needsYou: Item[]; finished: Item[]; working: Item[]; older: Item[]; olderUnseen: number };

/** The contest that this line stands for, until you picked one of its attempts. */
export const contestIn = ({ contest }: Pick<TaskLine, 'contest'>) => (contest && !contest.alone ? contest : undefined);
/** The tasks behind one line. */
export const idsOf = (task: Pick<TaskLine, 'id' | 'contest'>): number[] => contestIn(task)?.attempts.map(({ id }) => id) ?? [task.id];
/** The page that one line of work opens. */
export const addressOf = (task: Pick<TaskLine, 'id' | 'contest'>): string => `#/${contestIn(task) ? 'contest' : 'task'}/${task.id}`;
/** The attempts in one line, such as "A: Ready. B: Do". */
export const attemptsLine = ({ attempts }: NonNullable<TaskLine['contest']>): string => attempts.map(({ letter, says }) => `${letter}: ${says}`).join('. ');

const DAY_MS = 24 * 3_600_000;
const URGENCY = { red: 0, amber: 1, grey: 2 };
/** For a task these are your terminal and the agent of its step. */
export const chatsOf = (item: Item): SessionLine[] => (item.kind === 'task' ? item.chats : [item.session]);
const newest = (a: Item, b: Item) => b.at - a.at;
const urgency = (item: Item) => (item.kind === 'task' && item.task.alert === 'red' ? URGENCY.red : URGENCY.amber);

/** The chat of a task that you would go to: the one that waits for you, else one that is still open. */
export function chatOf(sessions: SessionLine[], tasks: number[]): SessionLine | null {
  const own = sessions.filter(({ task }) => task !== null && tasks.includes(task));
  return own.find(({ state }) => state === 'waiting') ?? own.find(({ open }) => open) ?? null;
}

/** Puts tasks and chats into one list. A chat that works on a task has no row of its own, because the task stands for it. */
export function groupWork(tasks: TaskLine[], sessions: SessionLine[], now: number): Groups {
  const groups: Groups = { needsYou: [], finished: [], working: [], older: [], olderUnseen: 0 };

  for (const task of tasks) {
    const ids = idsOf(task);
    const own = sessions.filter((session) => session.task !== null && ids.includes(session.task));
    const session = chatOf(own, ids);
    const item: Item = { kind: 'task', key: `task ${task.id}`, project: task.project, at: task.changedAt, task, session, chats: own };
    if (task.alert !== 'grey' || (task.open && session?.state === 'waiting')) groups.needsYou.push(item);
    else if (!task.open) groups.older.push(item);
    else groups.working.push(item);
  }

  const openTasks = new Set(tasks.filter(({ open }) => open).flatMap(idsOf));
  for (const session of sessions) {
    if (session.task !== null && (openTasks.has(session.task) || !isBusy(session))) continue;
    // Without words there is nothing to recognise it by, so it shows only while something happens.
    if (!session.title && !session.asked && !isBusy(session)) continue;
    const item: Item = { kind: 'session', key: session.id, project: session.project, at: session.since, session };
    if (session.state === 'waiting') groups.needsYou.push(item);
    else if (isBusy(session)) groups.working.push(item);
    else if (session.state === 'finished' && now - session.since < DAY_MS) groups.finished.push(item);
    else groups.older.push(item);
  }

  groups.needsYou.sort((a, b) => urgency(a) - urgency(b) || a.at - b.at);
  groups.finished.sort(newest);
  groups.working.sort(newest);
  const lastUsed = new Map<string, number>();
  for (const { project, at } of groups.older) lastUsed.set(project, Math.max(at, lastUsed.get(project) ?? 0));
  groups.older.sort((a, b) => lastUsed.get(b.project)! - lastUsed.get(a.project)! || a.project.localeCompare(b.project) || newest(a, b));
  groups.olderUnseen = groups.older.filter((item) => item.kind === 'session' && item.session.state === 'finished').length;
  return groups;
}

/** Keeps the order you see while you are about to click. New rows come at the end. */
export function keepOrder<T extends { key: string }>(shown: T[], next: T[]): T[] {
  const places = new Map(shown.map(({ key }, i) => [key, i]));
  return [...next].sort((a, b) => (places.get(a.key) ?? Infinity) - (places.get(b.key) ?? Infinity) || 0);
}

const plain = (line: string) => line.replace(/^\s*(#+|[-*>]|\d+\.)\s+/, '').replace(/\*\*|__|`/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').trim();
/** The text of an agent without the signs of markdown. */
export const readable = (text: string) => text.split('\n').map(plain).join('\n').replace(/\n{3,}/g, '\n\n').trim();
const isHeading = (line: string) => /^\s*#+\s/.test(line);
export const lines = (text: string) => text.split('\n').map(plain).filter((line) => /[\p{L}\p{N}]/u.test(line));

/** The line under a chat's title. A question to you is mostly at the end of what the agent said. */
export function lineOf({ state, asked, said }: SessionLine): { label: string; text: string } {
  if (state === 'waiting') return { label: 'Waits for you', text: lines(said).at(-1) ?? '' };
  const [question = ''] = lines(asked);
  if (state === 'working') return { label: question && 'You asked', text: question };
  // A heading such as "Result" says nothing on its own.
  const text = lines(said.split('\n').filter((line) => !isHeading(line)).join('\n'))[0] ?? lines(said)[0] ?? '';
  return { label: state === 'stopped' ? 'Stopped halfway' : '', text: text || (question && `You asked: ${question}`) };
}

export const titleOf = ({ private: hidden, title, asked, workspace, project }: SessionLine) => (hidden ? 'Private chat' : title || lines(asked)[0] || workspace || project);
export const PRIVATE = "It is not in one of your projects, so lgtm doesn't show what it is about.";

export const START = 'Start Claude in a project folder on your computer. Type /lgtm when you want proof at the end.';

/** lgtm can show the terminal of these. An agent of lgtm gets one when you ask for it. */
export const canShow = (where: SessionLine['where']): where is 'orca' | 'agent' => where === 'orca' || where === 'agent';

/** lgtm gives your answer to an agent only from the page of the task. So while one asks, nothing offers a terminal to type it in. */
export const isAskedByAgent = ({ asker }: Pick<TaskLine, 'asker'>): boolean => asker !== undefined;
/** Whether a button can bring this chat of the item to the front. */
export const offersTerminal = (item: Item, session = item.session): boolean => !!session?.open && !(item.kind === 'task' && isAskedByAgent(item.task));

const RUNS = { terminal: 'Runs in a terminal outside Orca', editor: 'Runs in an editor', elsewhere: 'Runs outside Orca' };
/** lgtm can only show terminals in Orca. For any other chat it says where to look. */
export function howToFind({ where, folder, branch }: Pick<SessionLine, 'folder' | 'branch'> & { where: Exclude<SessionLine['where'], 'orca' | 'agent'> }): string {
  // A private chat has no folder, and then the program would tell nothing you could use.
  const start = `${RUNS[folder ? where : 'elsewhere']}. lgtm can't bring it to the front.`;
  if (!folder) return start;
  return where === 'elsewhere' ? `${start} Its folder is ${folder}.` : `${start} Look for the window in ${folder}${branch && `, branch ${branch}`}.`;
}

/** What is missing from the list of chats, and why. `at` is when Orca last answered. */
export function missingChats({ problem, at, outsideRead }: { problem: Error | null; at: number; outsideRead: boolean }): string[] {
  return [
    ...(problem ? [at ? `Orca does not answer. You see its chats as they were at ${timeOf(at)}. Is Orca open?` : 'Orca does not answer, so its chats are missing here. Is Orca open?'] : []),
    ...(outsideRead ? [] : ["lgtm can't look for chats outside Orca right now."]),
  ];
}

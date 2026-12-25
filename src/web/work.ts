import type { SessionLine, TaskLine } from './api.ts';

export type Item = { key: string; project: string; at: number } & ({ kind: 'task'; task: TaskLine; session: SessionLine | null } | { kind: 'session'; session: SessionLine });
export type Groups = { needsYou: Item[]; finished: Item[]; working: Item[]; older: Item[]; olderUnseen: number };

const DAY_MS = 24 * 3_600_000;
const URGENCY = { red: 0, amber: 1, grey: 2 };
const atWork = ({ state }: SessionLine) => state === 'working' || state === 'waiting';
const newest = (a: Item, b: Item) => b.at - a.at;
const urgency = (item: Item) => (item.kind === 'task' && item.task.alert === 'red' ? URGENCY.red : URGENCY.amber);

/** Puts tasks and chats into one list. A chat that works on a task has no row of its own, because the task stands for it. */
export function groupWork(tasks: TaskLine[], sessions: SessionLine[], now: number): Groups {
  const groups: Groups = { needsYou: [], finished: [], working: [], older: [], olderUnseen: 0 };

  for (const task of tasks) {
    const own = sessions.filter((session) => session.task === task.id);
    const session = own.find(({ state }) => state === 'waiting') ?? own.find(({ open }) => open) ?? null;
    const item: Item = { kind: 'task', key: `task ${task.id}`, project: task.project, at: task.changedAt, task, session };
    if (task.alert !== 'grey' || (task.open && session?.state === 'waiting')) groups.needsYou.push(item);
    else if (!task.open) groups.older.push(item);
    else groups.working.push(item);
  }

  const openTasks = new Set(tasks.filter(({ open }) => open).map(({ id }) => id));
  for (const session of sessions) {
    if (session.task !== null && (openTasks.has(session.task) || !atWork(session))) continue;
    // Without words there is nothing to recognise it by, so it shows only while something happens.
    if (!session.title && !session.asked && !atWork(session)) continue;
    const item: Item = { kind: 'session', key: session.id, project: session.project, at: session.since, session };
    if (session.state === 'waiting') groups.needsYou.push(item);
    else if (session.state === 'working') groups.working.push(item);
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
  if (state === 'working') return { label: 'You asked', text: lines(asked)[0] ?? '' };
  // A heading such as "Result" says nothing on its own.
  const text = lines(said.split('\n').filter((line) => !isHeading(line)).join('\n'))[0] ?? lines(said)[0] ?? '';
  return { label: state === 'stopped' ? 'Stopped halfway' : '', text: text || (lines(asked)[0] ? `You asked: ${lines(asked)[0]}` : '') };
}

export const titleOf = ({ title, asked, workspace, project }: SessionLine) => title || lines(asked)[0] || workspace || project;

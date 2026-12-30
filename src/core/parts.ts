import { FIRST_MODELS } from './models.ts';
import type { Part, Risk, Task } from './task.ts';

/** What a helper works on: a task, and the numbers of its parts. One chat can work on two tasks at once, so the task is always named. */
export type Mark = { task: number; parts: number[] };

const MARK = /^\s*lgtm\s+(\d+)\/(\d+(?:\s*,\s*\d+)*)\s*:\s*/i;

/** Takes "lgtm 10/2,3: " off the start of a helper's description. */
export function readMark(description: string): { mark?: Mark; about: string } {
  const found = MARK.exec(description);
  if (!found) return { about: description };
  return { mark: { task: Number(found[1]), parts: found[2]!.split(',').map(Number) }, about: description.slice(found[0].length) };
}

/**
 * The helpers of one task, by the id of the part they work on. `whole` has those that name no part of it.
 * A chat works for one task at a time, but its helpers can be marked for another one.
 */
export function helpersOf<T extends { mark?: Mark }>(task: Pick<Task, 'id' | 'parts'>, chats: { task: number | null; helpers: T[] }[]): { parts: Record<string, T[]>; whole: T[] } {
  const own = chats.flatMap((chat) => chat.helpers.filter(({ mark }) => (mark ? mark.task : chat.task) === task.id));
  const isOn = ({ mark }: T, i: number) => mark?.parts.includes(i + 1);
  return {
    parts: Object.fromEntries(task.parts.map(({ id }, i) => [id, own.filter((helper) => isOn(helper, i))])),
    whole: own.filter((helper) => !task.parts.some((_, i) => isOn(helper, i))),
  };
}

/** "high, database, for 1 3, after 2 | name". The numbers after "for" are the decisions it makes true, and after "after" the earlier parts it waits for. */
export const PART = String.raw`(low|medium|high)\b([^|\n]*)\|\s*(.+?)`;

const FILLERS = ['', 'and', 'database'];
const LISTS = {
  for: { fillers: ['decision', 'decisions'], number: /^d?(\d+)$/, id: 'd' },
  after: { fillers: ['part', 'parts'], number: /^p?(\d+)$/, id: 'p' },
};
type List = keyof typeof LISTS;
const wordsIn = (extras: string) => extras.toLowerCase().split(/[\s,&]+/);

/** The ids that each list names. A list that says something else is null. */
function idsIn(extras: string): Record<List, string[] | null> {
  const ids: Record<List, string[] | null> = { for: [], after: [] };
  let list: List = 'for';
  for (const word of wordsIn(extras)) {
    if (word === 'for' || word === 'after') {
      list = word;
      continue;
    }
    const { fillers, number, id } = LISTS[list];
    if (FILLERS.includes(word) || fillers.includes(word)) continue;
    const known = ids[list];
    const found = number.exec(word);
    ids[list] = found && known && [...new Set([...known, `${id}${Number(found[1])}`])];
  }
  return ids;
}

/** Takes out a model, such as "opus", "model: opus" or "with claude-opus-5-6". A part has none, and an unknown word would cost it its numbers. */
function withoutModel(extras: string, models: string[]): string {
  const names = [...models, ...FIRST_MODELS].map((name) => RegExp.escape(name)).join('|');
  return extras.replace(new RegExp(String.raw`(?<![\w-])(?:(?:model|with|on)\b[\s:=]*)*[("'\x60]*(?:claude-[\w.-]*\w|${names})(?![\w-])(?:\s+\d+\.\d+)?[)"'\x60]*`, 'gi'), ' ');
}

/** Whether all that stands between the risk and the name makes sense. */
export const isClear = ([, , extras]: RegExpMatchArray) => Object.values(idsIn(extras!)).every((ids) => ids !== null);

/**
 * Takes what `PART` found. Each number names a decision or a part by its place in the task, as people and agents type it.
 * Agents don't always write it as asked. A part with unclear numbers stays, without them, because a high-risk part that vanishes never asks for its own yes.
 */
export function partFrom(found: RegExpMatchArray, i: number, models: string[] = FIRST_MODELS): Part {
  const [, risk, written, name] = found;
  const extras = withoutModel(written!, models);
  const { for: decisions, after } = idsIn(extras);
  return {
    id: `p${i + 1}`, name: name!.trim(), risk: risk!.toLowerCase() as Risk, changesDatabase: wordsIn(extras).includes('database'),
    ...(decisions?.length && { decisions }), ...(after?.length && { after }),
  };
}

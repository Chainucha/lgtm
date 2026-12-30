import { FAMILIES, FIRST_MODELS } from './models.ts';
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
/** Stands where a line named a model. Nobody can type it. */
const MODEL = '\0';
/** A model with a number apart from its name, such as "opus 3". After "for" the number can be a decision too. */
const NUMBERED = '\0\0';

/** The ids that each list names. A list that says something else is null. */
function idsIn(extras: string): Record<List, string[] | null> {
  const ids: Record<List, string[] | null> = { for: [], after: [] };
  let list: List = 'for';
  let began = false;
  for (const piece of extras.toLowerCase().split(',')) {
    // Such as "run it on opus". Its words are about the model. With a number, or once a list began, they can mean something else.
    const isAside = !began && piece.includes(MODEL) && !/\d|\b(for|after)\b/.test(piece);
    let afterModel = false;
    for (const word of piece.split(/[\s&]+/)) {
      if (word === 'for' || word === 'after') {
        list = word;
        began = true;
        afterModel = false;
        continue;
      }
      if (word.startsWith(MODEL)) {
        afterModel = true;
        if (began && word === NUMBERED) ids[list] = null;
        continue;
      }
      const { fillers, number, id } = LISTS[list];
      if (isAside || FILLERS.includes(word) || fillers.includes(word)) continue;
      const known = ids[list];
      const found = afterModel ? null : number.exec(word);
      ids[list] = found && known && [...new Set([...known, `${id}${Number(found[1])}`])];
    }
  }
  return ids;
}

/** Marks each model, such as "opus", "Claude Opus 5.6", "model: gpt-6" or "with claude-opus-5-6". A part has none, and its words and its version would cost the part its numbers. */
function markModels(extras: string, models: string[]): string {
  const names = [...models, ...FAMILIES].map((name) => RegExp.escape(name)).join('|');
  const known = String.raw`(?:(?:model|with|on|by)\b[\s:=]*)*[("'\x60]*(?:claude-[\w.-]*\w|(?:claude\s+)?(?:${names})|claude)`;
  const unknown = String.raw`(?:(?:with|on|by)\s+)?model\s*[:=]\s*["'\x60]*(?!(?:for|after|database)\b)[a-z][\w.-]*`;
  const version = String.raw`(?:\[\w+\])?(?<number>[\s-]*\d+(?:[.-]\d+)*)?`;
  const markFor = (...found: unknown[]) => (/^\s[^.]+$/.test((found.at(-1) as { number?: string }).number ?? '') ? NUMBERED : MODEL);
  return extras.replace(new RegExp(String.raw`(?<![\w-])[("'\x60]*(?:${known}|${unknown})${version}(?![\w-])(?:\s+model\b)?[)"'\x60]*`, 'gi'), (...found) => ` ${markFor(...found)} `);
}

/** Whether all that stands between the risk and the name makes sense. */
export const isClear = ([, , extras]: RegExpMatchArray) => Object.values(idsIn(extras!)).every((ids) => ids !== null);

/**
 * Takes what `PART` found. Each number names a decision or a part by its place in the task, as people and agents type it.
 * Agents don't always write it as asked. A part with unclear numbers stays, without them, because a high-risk part that vanishes never asks for its own yes.
 */
export function partFrom(found: RegExpMatchArray, i: number, models: string[] = FIRST_MODELS): Part {
  const [, risk, written, name] = found;
  const extras = markModels(written!, models);
  const { for: decisions, after } = idsIn(extras);
  return {
    id: `p${i + 1}`, name: name!.trim(), risk: risk!.toLowerCase() as Risk, changesDatabase: extras.toLowerCase().split(/[\s,&]+/).includes('database'),
    ...(decisions?.length && { decisions }), ...(after?.length && { after }),
  };
}

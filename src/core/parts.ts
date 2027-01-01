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
export const PART = String.raw`(low|medium|high)(?![a-z\d])([^|\n]*)\|\s*(?:\*\*|\*(?=\w))?\s*(.+?)`;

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
      if (found) began = true;
      ids[list] = found && known && [...new Set([...known, `${id}${Number(found[1])}`])];
    }
  }
  return ids;
}

/** Marks each model, such as "opus", "Claude Opus 5.6", "model: gpt-6" or "with claude-opus-5-6". A part has none, and its words and its version would cost the part its numbers. */
function markModels(extras: string, models: string[]): string {
  // The pattern gets very slow on a long row of brackets, and no real line is that long.
  if (extras.length > 300) return extras;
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
  const [, risk, , name] = found;
  const extras = plainExtras(found);
  // A name with a "|" can hold a risk that belongs before it.
  const words = `${risk} ${extras} ${name!.slice(0, Math.max(0, name!.lastIndexOf('|')))}`;
  const { for: decisions, after } = idsIn(markModels(extras, models));
  return {
    id: `p${i + 1}`, name: name!.trim(), risk: highestIn(words), changesDatabase: /\bdatabase\b/i.test(words),
    ...(decisions?.length && { decisions }), ...(after?.length && { after }),
  };
}

/** Agents also write "medium-high". Then the highest one counts, because a risk that is read too low lets a cheap model do the work. */
const highestIn = (words: string): Risk => (['high', 'medium', 'low'] as const).find((risk) => new RegExp(String.raw`\b${risk}\b`, 'i').test(words))!;

/** What stands between the risk and the name, without the marks of bold words and code. */
const plainExtras = ([, , extras]: RegExpMatchArray) => extras!.replace(/[*`]|\b_|_\b/g, '');

const MARKS = String.raw`[\s*_\x60]*`;
const PART_LINE = new RegExp(String.raw`^[\s*_\x60>#+•-]*(?:\d+[.)])?${MARKS}PART(?:\s*\d+)?${MARKS}:${MARKS}${PART}${MARKS}$`, 'i');
const RISK = /(?<![\p{L}\d])(?:low|medium|high|database)(?![\p{L}\d])/iu;

/** Whether a line looks like a part. A plan can also have a heading, such as "PART 2: the table", and that one names no risk. */
function isLikePart(line: string): boolean {
  if (/^[^\p{L}]*PART(?!\p{L})/u.test(line) && (/^[^\p{L}]*PART[\s*_`]*:[\s*_`]*\S/u.test(line) || RISK.test(line) || /(?<!\p{L})risk/iu.test(line))) return true;
  const end = line.lastIndexOf('|');
  if (end < 0) return false;
  return /(?<!\p{L})PART(?!\p{L})/u.test(line.slice(0, end)) || (/^[^\p{L}]*part(?!\p{L})/iu.test(line) && (RISK.test(line) || /:.*risk/i.test(line.slice(0, end))));
}

/** Whether any other line sets a high risk apart with a "|", such as the row of a table. The name of a file, such as "database.ts", is no risk. */
const isLikeRisk = (line: string): boolean => line.includes('|') && /(?<![\p{L}\d])(?:high|database(?!(?:\.\w+)*\.(?:[cm]?[jt]sx?|css|json|md|py)\b))(?![\p{L}\d])/iu.test(line);
/** The other lines that lgtm asks for. */
const OTHER_LINE = /^[^\p{L}]*(?:MODEL|FILES|SHARES|LGTM|SHOWS|NOT DONE|FIX FIRST)[\s*_`]*:/u;
/** All that can stand between the risk and the name when lgtm knows what it means. */
const KNOWN_WORD = /^(?:|and|database|risk|decisions?|parts?|for|after|all|none|[dp]?\d+(?:-\d+)?)$/;

/** A name such as "Migrate users (high risk)". In "Show high-risk parts in red" the words are only what the part is about. */
const RISK_IN_NAME = /^\s*high[\s-]*risk\s*(?:$|[^\p{L}\d\s])|[([]\s*high[\s-]*risk\b|[-–—:,;]\s*high[\s-]*risk\W*$/iu;

/** Whether lgtm knows every word that can say something about the risk. */
const saysOnlyTheRisk = (found: RegExpMatchArray, models: string[]): boolean =>
  !found[3]!.includes('|') && !RISK_IN_NAME.test(found[3]!) && markModels(plainExtras(found), models).toLowerCase().split(/[\s,&()]+/).every((word) => word.startsWith(MODEL) || KNOWN_WORD.test(word));

/**
 * `unread` are the lines of parts that lgtm can't read. The parts of `unclear` lines stay, without the numbers that they name.
 * `doubtful` lines can say more about a risk than lgtm understands. A plan is safe only when it has none, because no list of odd spellings is ever complete.
 */
export type PartLines = { parts: Part[]; unread: string[]; unclear: string[]; doubtful: string[] };

export function readParts(text: string, models: string[] = FIRST_MODELS): PartLines {
  const read: PartLines = { parts: [], unread: [], unclear: [], doubtful: [] };
  for (const line of text.split('\n').map((one) => one.trim())) {
    const found = PART_LINE.exec(line);
    if (found) {
      read.parts.push(partFrom(found, read.parts.length, models));
      if (!saysOnlyTheRisk(found, models)) read.doubtful.push(line);
      const extras = plainExtras(found);
      const hasList = /\d|\b(for|after)\b/i.test(extras);
      if (hasList && Object.values(idsIn(markModels(extras, models))).includes(null)) read.unclear.push(line);
    } else if (OTHER_LINE.test(line)) continue;
    else if (isLikePart(line)) read.unread.push(line);
    else if (isLikeRisk(line)) read.doubtful.push(line);
  }
  return read;
}

/** The parts of a plan that change the database. A PART line that lgtm can't read counts too when it names the database, because in a contest such a change must not go by unseen. The name of a file or folder doesn't count. */
export const databaseParts = ({ parts, unread }: Pick<PartLines, 'parts' | 'unread'>): Omit<Part, 'id' | 'after'>[] => [
  ...parts.filter(({ changesDatabase }) => changesDatabase).map(({ id: _, after: __, ...part }) => part),
  ...unread.filter((line) => /(?<![\w/\\.-])database(?![\w/\\-]|\.\w)/i.test(line)).map((line) => ({ name: line.slice(0, 100), risk: 'high' as const, changesDatabase: true })),
];

/** For the history. */
export const leftOutOf = ({ unread, unclear }: Pick<PartLines, 'unread' | 'unclear'>): string[] => [
  ...unread.map((line) => `lgtm can't read "${line.slice(0, 100)}"`),
  ...unclear.map((line) => `The numbers in "${line.slice(0, 100)}" are not clear`),
];

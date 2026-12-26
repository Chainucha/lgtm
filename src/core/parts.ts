import type { Part, Risk } from './task.ts';

/** "high, database, for 1 3 | name". The numbers are the decisions that the part makes true. */
export const PART = String.raw`(low|medium|high)\b([^|\n]*)\|\s*(.+?)`;

const FILLERS = ['', 'and', 'for', 'database', 'decision', 'decisions'];
const wordsIn = (extras: string) => extras.toLowerCase().split(/[\s,&]+/);
const numbersIn = (extras: string) => wordsIn(extras).filter((word) => !FILLERS.includes(word)).map((word) => (/^d?\d+$/.test(word) ? Number(word.replace('d', '')) : null));

/** Whether all that stands between the risk and the name makes sense. */
export const isClear = ([, , extras]: RegExpMatchArray) => !numbersIn(extras!).includes(null);

/**
 * Takes what `PART` found. Each number names a decision by its place in the task, as people and agents type it.
 * Agents don't always write it as asked. A part with unclear numbers stays, without them, because a high-risk part that vanishes never asks for its own yes.
 */
export function partFrom(found: RegExpMatchArray, i: number): Part {
  const [, risk, extras, name] = found;
  const decisions = isClear(found) ? [...new Set(numbersIn(extras!).map((number) => `d${number}`))] : [];
  return { id: `p${i + 1}`, name: name!.trim(), risk: risk!.toLowerCase() as Risk, changesDatabase: wordsIn(extras!).includes('database'), ...(decisions.length && { decisions }) };
}

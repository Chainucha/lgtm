import type { Part, Risk } from './task.ts';

/** "high, database, for 1 3 | name". The numbers are the decisions that the part makes true. */
export const PART = String.raw`(low|medium|high)\s*(,\s*database)?\s*(?:,\s*for\s+(\d+(?:[\s,]+\d+)*))?\s*\|\s*(.+?)`;

/** Takes what `PART` found. Each number names a decision by its place in the task, as people and agents type it. */
export function partFrom([, risk, database, numbers, name]: RegExpMatchArray, i: number): Part {
  const decisions = [...new Set(numbers?.match(/\d+/g)?.map((number) => `d${Number(number)}`))];
  return { id: `p${i + 1}`, name: name!.trim(), risk: risk!.toLowerCase() as Risk, changesDatabase: database !== undefined, ...(decisions.length && { decisions }) };
}

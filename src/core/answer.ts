import { PART, partFrom } from './parts.ts';
import { type FixFirst, readFixFirst } from './fix-first.ts';
import type { Part } from './task.ts';

/** `models` has what stands after each "MODEL:". */
export type Answer = { passed: boolean; why: string; parts: Part[]; models: string[]; shows: string[]; notDone: string[]; fixFirst: FixFirst };

const RESULT = /^[\s*_`>#-]*LGTM:\s*(passed|failed)\b[\s*_`]*[-–—:]*\s*(.*?)[\s*_`]*$/gim;
const PARTS = new RegExp(String.raw`^[\s*_\x60>#-]*PART:\s*${PART}[\s*_\x60]*$`, 'gim');
// Only in capitals, because a plan can have a line of its own about a model of data.
const MODEL = /^[\s*_`>#-]*MODEL:[*_` \t]*(\S.*?)[\s*_`]*$/gm;
const SHOWS = /^[\s*_`>#-]*SHOWS:\s*(.+?)[\s*_`]*$/gim;

const NOT_DONE = /^[\s*_`>#-]*NOT DONE:[*_` \t]*(\S.*?)[\s*_`]*$/gim;

/** Reads the result line an agent was asked for, or null when it is missing. `models` are the names in Settings. */
export function readResult(text: string, models?: string[]): Answer | null {
  const last = [...text.matchAll(RESULT)].at(-1);
  if (!last) return null;
  const parts = [...text.matchAll(PARTS)].map((found, i) => partFrom(found, i, models));
  const linesOf = (pattern: RegExp) => [...text.matchAll(pattern)].map(([, line]) => line!);
  return { passed: last[1]!.toLowerCase() === 'passed', why: last[2] || 'No reason given', parts, models: linesOf(MODEL), shows: linesOf(SHOWS), notDone: linesOf(NOT_DONE), fixFirst: readFixFirst(text) };
}

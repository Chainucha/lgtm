import { type FixFirst, readFixFirst } from './fix-first.ts';
import { type PartLines, readParts } from './parts.ts';

/** `models` has what stands after each "MODEL:". */
export type Answer = PartLines & { passed: boolean; why: string; models: string[]; shows: string[]; notDone: string[]; fixFirst: FixFirst };

const RESULT = /^[\s*_`>#-]*LGTM:\s*(passed|failed)\b[\s*_`]*[-–—:]*\s*(.*?)[\s*_`]*$/gim;
// Only in capitals, because a plan can have a line of its own about a model of data.
const MODEL = /^[\s*_`>#-]*MODEL:[*_` \t]*(\S.*?)[\s*_`]*$/gm;
const SHOWS = /^[\s*_`>#-]*SHOWS:\s*(.+?)[\s*_`]*$/gim;

const NOT_DONE = /^[\s*_`>#-]*NOT DONE:[*_` \t]*(\S.*?)[\s*_`]*$/gim;

/** Reads the result line an agent was asked for, or null when it is missing. `models` are the names in Settings. */
export function readResult(text: string, models?: string[]): Answer | null {
  const last = [...text.matchAll(RESULT)].at(-1);
  if (!last) return null;
  const linesOf = (pattern: RegExp) => [...text.matchAll(pattern)].map(([, line]) => line!);
  return { passed: last[1]!.toLowerCase() === 'passed', why: last[2] || 'No reason given', ...readParts(text, models), models: linesOf(MODEL), shows: linesOf(SHOWS), notDone: linesOf(NOT_DONE), fixFirst: readFixFirst(text) };
}

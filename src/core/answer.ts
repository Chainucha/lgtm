import { PART, partFrom } from './parts.ts';
import type { Part } from './task.ts';

export type Answer = { passed: boolean; why: string; parts: Part[]; shows: string[] };

const RESULT = /^[\s*_`>#-]*LGTM:\s*(passed|failed)\b[\s*_`]*[-–—:]*\s*(.*?)[\s*_`]*$/gim;
const PARTS = new RegExp(String.raw`^[\s*_\x60>#-]*PART:\s*${PART}[\s*_\x60]*$`, 'gim');
const SHOWS = /^[\s*_`>#-]*SHOWS:\s*(.+?)[\s*_`]*$/gim;

/** Reads the result line an agent was asked for, or null when it is missing. */
export function readResult(text: string): Answer | null {
  const last = [...text.matchAll(RESULT)].at(-1);
  if (!last) return null;
  const parts = [...text.matchAll(PARTS)].map(partFrom);
  return { passed: last[1]!.toLowerCase() === 'passed', why: last[2] || 'No reason given', parts, shows: [...text.matchAll(SHOWS)].map(([, shows]) => shows!) };
}

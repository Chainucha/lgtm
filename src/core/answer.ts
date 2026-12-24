import type { Part, Risk } from './task.ts';

export type Answer = { passed: boolean; why: string; parts: Part[] };

const RESULT = /^[\s*_`>#-]*LGTM:\s*(passed|failed)\b[\s*_`]*[-–—:]*\s*(.*?)[\s*_`]*$/gim;
const PART = /^[\s*_`>#-]*PART:\s*(low|medium|high)\s*(,\s*database)?\s*\|\s*(.+?)[\s*_`]*$/gim;

/** Reads the last line an agent was asked to end with, or null when it is missing. */
export function readResult(text: string): Answer | null {
  const last = [...text.matchAll(RESULT)].at(-1);
  if (!last) return null;
  const parts = [...text.matchAll(PART)].map(([, risk, database, name], i) => ({
    id: `p${i + 1}`,
    name: name!,
    risk: risk!.toLowerCase() as Risk,
    changesDatabase: database !== undefined,
  }));
  return { passed: last[1]!.toLowerCase() === 'passed', why: last[2] || 'No reason given', parts };
}

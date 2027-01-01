import { type FixFirst, readFixFirst } from './fix-first.ts';
import { ownWords } from './own-words.ts';
import { type PartLines, readParts } from './parts.ts';
import type { Question } from './task.ts';

/** `models` has what stands after each "MODEL:", and `files` and `shares` the same for a plan that can be split. */
export type Answer = PartLines & { passed: boolean; why: string; models: string[]; files: string[]; shares: string[]; shows: string[]; notDone: string[]; fixFirst: FixFirst };

const RESULT = /^[\s*_`>#-]*LGTM:\s*(passed|failed)\b[\s*_`]*[-–—:]*\s*(.*?)[\s*_`]*$/gim;
// Only in capitals, because a plan can have a line of its own about a model of data.
const MODEL = /^[\s*_`>#-]*MODEL:[*_` \t]*(\S.*?)[\s*_`]*$/gm;
const FILES = /^[\s*_`>#-]*FILES:[*_` \t]*(\S.*?)\s*$/gm;
const SHARES = /^[\s*_`>#-]*SHARES:[*_` \t]*(\S.*?)\s*$/gm;
const SHOWS = /^[\s*_`>#-]*SHOWS:\s*(.+?)[\s*_`]*$/gim;

const ASKS = /^[\s*_`>#-]*LGTM:\s*asks\b[\s*_`]*[-–—:]*\s*(.*?)[\s*_`]*$/i;
const OPTION = /^[\s*_`>#-]*OPTION:\s*(.+?)[\s*_`]*$/i;

const NOT_DONE = /^[\s*_`>#-]*NOT DONE:[*_` \t]*(\S.*?)[\s*_`]*$/gim;

const linesOf = (text: string, pattern: RegExp) => [...text.matchAll(pattern)].map(([, line]) => line!);

/** The questions at the end of a message, each with the options below it. A result that comes after a question counts more, because the agent went on. */
export function readQuestions(message: string): Question[] {
  const text = ownWords(message);
  const result = [...text.matchAll(RESULT)].at(-1);
  const questions: { question: string; options: string[] }[] = [];
  for (const line of text.slice(result ? result.index + result[0].length : 0).split('\n')) {
    const question = ASKS.exec(line)?.[1];
    const option = OPTION.exec(line)?.[1];
    if (question && !questions.some((one) => one.question === question)) questions.push({ question, options: [] });
    else if (option && questions.length && !questions.at(-1)!.options.includes(option)) questions.at(-1)!.options.push(option);
  }
  return questions.map(({ question, options }) => ({ question, ...(options.length && { options }) }));
}

/**
 * A plan, with the lines about its files that the planner sent when lgtm asked for them. The plan stands, so nothing else of that answer counts.
 * It stays without them when the planner could not say them, when their numbers mean other parts than those of the plan, or when a change of the database comes up only now.
 */
export function withFiles(plan: string, answer: string): string {
  const partsIn = (text: string) => readParts(text).parts.map(({ name, changesDatabase, after }) => ({ name, changesDatabase, after }));
  const [own, others] = [partsIn(plan), partsIn(answer)];
  const isOther = own.length ? others.length > 0 && JSON.stringify(own) !== JSON.stringify(others) : others.some(({ changesDatabase }) => changesDatabase);
  if (isOther || readQuestions(answer).length || readResult(answer)?.passed === false) return plan;
  return [plan, ...linesOf(answer, FILES).map((line) => `FILES: ${line}`), ...linesOf(answer, SHARES).map((line) => `SHARES: ${line}`)].join('\n');
}

/** Reads the result line an agent was asked for, or null when it is missing. `models` are the names in Settings. */
export function readResult(text: string, models?: string[]): Answer | null {
  const last = [...ownWords(text).matchAll(RESULT)].at(-1);
  if (!last) return null;
  // Only the result decides something. The other lines are pointers and claims, and one that gets lost is worse than one too many, so they are read in the whole message.
  return { passed: last[1]!.toLowerCase() === 'passed', why: last[2] || 'No reason given', ...readParts(text, models), models: linesOf(text, MODEL), files: linesOf(text, FILES), shares: linesOf(text, SHARES), shows: linesOf(text, SHOWS), notDone: linesOf(text, NOT_DONE), fixFirst: readFixFirst(text) };
}

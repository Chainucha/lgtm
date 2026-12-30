import { NotAllowed } from './task.ts';

/** `task` comes first, and `why` says what this work needs from it. */
export type Link = { task: number; why: string };

/** The option as you type it, with words to replace. */
const optionFor = (first: number) => `--after "${first} | what it needs from task ${first}"`;
/** Also when only the first number was changed. */
const EXAMPLE = /^what it needs from task \d+$/i;
/** The command that lets one task wait for another. */
export const linkCommand = (task: number, first: number) => `lgtm link ${task} ${optionFor(first)}`;

/** "3 | uses its new table" waits for task 3. */
export function readLink(input: string): Link {
  const at = input.indexOf('|');
  const number = (at < 0 ? input : input.slice(0, at)).trim();
  const why = at < 0 ? '' : input.slice(at + 1).replace(/\s+/g, ' ').trim();
  const first = /^\d+$/.test(number) ? Number(number) : null;
  if (first !== null && why && !EXAMPLE.test(why)) return { task: first, why };
  throw new NotAllowed(`Give the number of the task and your own reason: ${optionFor(first ?? 3)}, not "${input}". Tasks without a link run side by side, so link them only when the work can't start without the result of that task`);
}

/** The way from one task to another through what each one waits for, or null when there is none. */
function wayTo(goal: number, from: number, afterOf: (id: number) => number[], seen = new Set<number>()): number[] | null {
  if (from === goal) return [goal];
  if (seen.has(from)) return null;
  seen.add(from);
  for (const next of afterOf(from)) {
    const way = wayTo(goal, next, afterOf, seen);
    if (way) return [from, ...way];
  }
  return null;
}

/** Why a task can't wait for these tasks, or null when it can. */
export function circleProblem(task: number, after: number[], afterOf: (id: number) => number[]): string | null {
  for (const first of after) {
    if (first === task) return `Task ${task} can't wait for itself`;
    const way = wayTo(task, first, afterOf);
    if (!way) continue;
    const links = way.slice(1).map((next, i) => `${way[i]} after ${next}`);
    const through = links.length > 1 ? ` (${links.join(', ')})` : '';
    return `Task ${first} already waits for task ${task}${through}, so task ${task} can't wait for task ${first}`;
  }
  return null;
}

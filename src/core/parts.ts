import type { Part, Risk } from './task.ts';

/** "high, database, for 1 3, after 2 | name". The numbers after "for" are the decisions it makes true, and after "after" the earlier parts it waits for. */
export const PART = String.raw`(low|medium|high)\b([^|\n]*)\|\s*(.+?)`;

const FILLERS = ['', 'and', 'database'];
const LISTS = {
  for: { fillers: ['decision', 'decisions'], number: /^d?(\d+)$/, id: 'd' },
  after: { fillers: ['part', 'parts'], number: /^p?(\d+)$/, id: 'p' },
};
type List = keyof typeof LISTS;
const wordsIn = (extras: string) => extras.toLowerCase().split(/[\s,&]+/);

/** The ids that each list names. A list that says something else is null. */
function idsIn(extras: string): Record<List, string[] | null> {
  const ids: Record<List, string[] | null> = { for: [], after: [] };
  let list: List = 'for';
  for (const word of wordsIn(extras)) {
    if (word === 'for' || word === 'after') {
      list = word;
      continue;
    }
    const { fillers, number, id } = LISTS[list];
    if (FILLERS.includes(word) || fillers.includes(word)) continue;
    const known = ids[list];
    const found = number.exec(word);
    ids[list] = found && known && [...new Set([...known, `${id}${Number(found[1])}`])];
  }
  return ids;
}

/** Whether all that stands between the risk and the name makes sense. */
export const isClear = ([, , extras]: RegExpMatchArray) => Object.values(idsIn(extras!)).every((ids) => ids !== null);

/**
 * Takes what `PART` found. Each number names a decision or a part by its place in the task, as people and agents type it.
 * Agents don't always write it as asked. A part with unclear numbers stays, without them, because a high-risk part that vanishes never asks for its own yes.
 */
export function partFrom(found: RegExpMatchArray, i: number): Part {
  const [, risk, extras, name] = found;
  const { for: decisions, after } = idsIn(extras!);
  return {
    id: `p${i + 1}`, name: name!.trim(), risk: risk!.toLowerCase() as Risk, changesDatabase: wordsIn(extras!).includes('database'),
    ...(decisions?.length && { decisions }), ...(after?.length && { after }),
  };
}

import type { Review } from '../api.ts';
import { count, named } from '../words.ts';

/** `short` fits in one line on a phone. */
export type Known = { key: string; short: string; text: string; names: string[] };

/** What you should know before your yes, the worst first. It never blocks, because it was true at one moment and the merge looks again. */
export function thingsToKnow({ mergeTrouble, leftOut, tests }: Pick<Review, 'mergeTrouble' | 'leftOut' | 'tests'>): Known[] {
  const { into = '', clash = [], unsaved = [], folder = '' } = mergeTrouble ?? {};
  const { gone = [], skipped = [] } = tests ?? {};
  const files = `${count(leftOut.length, 'file')} ${leftOut.length === 1 ? 'is' : 'are'} not in a commit`;
  const lost = `${count(gone.length, 'test')} ${gone.length === 1 ? 'is' : 'are'} gone or renamed`;
  const off = `${count(skipped.length, 'test')} ${skipped.length === 1 ? 'is' : 'are'} skipped now`;
  const all: Known[] = [
    { key: 'clash', short: 'This would not merge', text: `This would not merge. ${into} changed the same lines in ${named(clash)}. Ask Claude to bring this up to date with ${into} first.`, names: clash },
    { key: 'unsaved', short: 'Unsaved work is in the way', text: `Unsaved work in ${folder} is in the way: ${named(unsaved)}. Save it or undo it there first.`, names: unsaved },
    { key: 'left out', short: files, text: `${files}, so ${leftOut.length === 1 ? 'it' : 'they'} would not be merged. Ask for a commit first, unless that is right.`, names: leftOut },
    { key: 'gone', short: lost, text: `${lost} since this task began.`, names: gone },
    { key: 'skipped', short: off, text: `${off}.`, names: skipped },
  ];
  return all.filter(({ names }) => names.length > 0);
}

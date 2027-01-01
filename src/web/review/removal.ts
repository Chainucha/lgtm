import type { RemovalAnswer } from '../../server/removal.ts';
import { bytesText, count } from '../words.ts';

/** What the question says will go. */
export const goesOf = ({ lines, comments, pictures, files, copy }: RemovalAnswer): string[] => [
  `The history with ${count(lines, 'line')}, and the tokens it used`,
  ...(pictures ? [count(pictures, 'picture')] : []),
  ...(files ? [`${count(files, pictures ? 'other file' : 'file')} with what the checks said`] : []),
  ...(comments ? [count(comments, 'comment')] : []),
  ...(copy === null ? [] : [`Its copy of the project in ${copy.folder}${copy.own.length ? '' : ', which has no unsaved work'}`]),
];

/** You can want these, and no commit has them. Empty when the copy has none. */
export const ownOf = ({ copy }: RemovalAnswer): string[] => (copy?.own ?? []).map(({ name, bytes, files, largest = [] }) => {
  const what = name.endsWith('.git/') ? ', a Git repository of its own' : files ? ` with ${count(files, 'file')}, such as ${[largest.slice(0, -1).join(', '), largest.at(-1)].filter(Boolean).join(' and ')}` : '';
  return `${name}${what}, ${bytes ? bytesText(bytes) : 'empty'}`;
});

export const staysOf = (id: number, { branch, lessons }: RemovalAnswer): string[] => [
  branch === null ? 'Your project and all that is in Git' : `The branch ${branch} with all commits`,
  ...(lessons ? [`${count(lessons, 'lesson')} from it`] : []),
  `The number ${id}, which no other task gets`,
];

/** Tasks that come after it can begin when it is gone, so you have to know that before. */
export const afterWords = (after: number[]): string =>
  `${after.length === 1 ? `Task ${after[0]} comes` : `Tasks ${after.slice(0, -1).join(', ')} and ${after.at(-1)} come`} after this one, and no longer ${after.length === 1 ? 'waits' : 'wait'} for it.`;

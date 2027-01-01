import type { RemovalAnswer } from '../../server/removal.ts';
import type { OwnFile } from '../../folders/copy.ts';
import { bytesText, count } from '../words.ts';

/** What the question says will go. */
export const goesOf = ({ lines, comments, pictures, files, copy, others = [] }: RemovalAnswer): string[] => [
  `The history with ${count(lines, 'line')}, and the tokens it used`,
  ...(pictures ? [count(pictures, 'picture')] : []),
  ...(files ? [`${count(files, pictures ? 'other file' : 'file')} with what the checks said`] : []),
  ...(comments ? [count(comments, 'comment')] : []),
  ...(copy === null ? [] : [`Its copy of the project in ${copy.folder}${copy.own.length ? '' : ', which has no unsaved work'}`]),
  ...others.map(({ folder, own }) => `The copy of another agent in ${folder}${own.length ? '' : ', which has no unsaved work'}`),
];

/** You can want these, and no commit has them. Empty when the copies have none. */
export const ownOf = ({ copy, others = [] }: RemovalAnswer): string[] => [
  ...(copy?.own ?? []).map((file) => ownLine(file)),
  ...others.flatMap(({ folder, own }) => own.map((file) => `${ownLine(file)}, in ${folder}`)),
];
const ownLine = ({ name, bytes, files, largest = [] }: OwnFile): string => {
  const what = name.endsWith('.git/') ? ', a Git repository of its own' : files ? ` with ${count(files, 'file')}, such as ${[largest.slice(0, -1).join(', '), largest.at(-1)].filter(Boolean).join(' and ')}` : '';
  return `${name}${what}, ${bytes ? bytesText(bytes) : 'empty'}`;
};

export const staysOf = (id: number, { branch, otherBranches = [], lessons }: RemovalAnswer): string[] => [
  branch === null ? 'Your project and all that is in Git' : `The branch ${branch} with all commits`,
  ...otherBranches.map((name) => `The branch ${name} of another agent`),
  ...(lessons ? [`${count(lessons, 'lesson')} from it`] : []),
  `The number ${id}, which no other task gets`,
];

/** Tasks that come after it can begin when it is gone, so you have to know that before. */
export const afterWords = (after: number[]): string =>
  `${after.length === 1 ? `Task ${after[0]} comes` : `Tasks ${after.slice(0, -1).join(', ')} and ${after.at(-1)} come`} after this one, and no longer ${after.length === 1 ? 'waits' : 'wait'} for it.`;

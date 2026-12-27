import type { Review } from '../api.ts';
import { count } from '../words.ts';

type Files = Review['files'];
export const linesIn = (files: Files) => files.reduce((sum, { added, removed }) => sum + added + removed, 0);
export const sizeOf = (files: Files) => `${linesIn(files)} lines in ${count(files.length, 'file')}`;

export const hasCode = ({ files, site }: Pick<Review, 'files' | 'site'>) => files.length > 0 || site !== null;

const MADE = /(^|\/)(dist|build|generated|__snapshots__)\/|(^|\/)(package-lock\.json|pnpm-lock\.yaml|[^/]+\.lock)$|\.(min\.(js|css)|snap|map|generated\.\w+)$/;
const TEST = /(^|\/)(tests?|__tests__|specs?|e2e)\/|\.(test|spec)\.\w+$/;
const rank = (path: string) => (MADE.test(path) ? 2 : TEST.test(path) ? 1 : 0);

/** What someone wrote comes first, then its tests, then what a tool wrote. */
export const byWorth = (files: Files): Files => [...files].sort((a, b) => rank(a.path) - rank(b.path));

/** The files that may stand open together before it is too much to read. */
export function openAtFirst(files: Files, most: number): Set<string> {
  let lines = 0;
  return new Set(files.filter((file) => {
    const own = linesIn([file]);
    if (rank(file.path) === 2 || lines + own >= most) return false;
    lines += own;
    return true;
  }).map(({ path }) => path));
}

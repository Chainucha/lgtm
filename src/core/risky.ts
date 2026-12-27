import { posix } from 'node:path';
import { changedLines, type FileChange } from './changes.ts';
import type { Part } from './task.ts';

/**
 * What a project calls risky: a change in one of `files`, and with `lines` only when a changed line matches it too.
 * With `database` it asks for nothing when a part already says that it changes the database.
 */
export type RiskyRule = { name: string; files: string[]; lines?: string | undefined; database: boolean };

/** Like a part, but lgtm found it in the changed files itself. It needs a yes of its own. */
export type Found = Part & { risk: 'high'; files: FileChange[] };

/** Git shows no lines of such a file. A task can cause that itself, in .gitattributes. */
const isUnreadable = (patch: string) => /^Binary files /m.test(patch) && !/^@@/m.test(patch);

function hits({ files, lines }: RiskyRule, change: FileChange): boolean {
  if (!files.some((pattern) => posix.matchesGlob(change.path, pattern))) return false;
  if (lines === undefined || isUnreadable(change.patch)) return true;
  const wanted = new RegExp(lines, 'i');
  return changedLines(change.patch).some((line) => wanted.test(line));
}

/** Only ever adds a yes. What a planner called high risk stays that. */
export function findRisky(rules: RiskyRule[], changes: FileChange[], parts: Part[]): Found[] {
  const isPlanned = parts.some(({ changesDatabase }) => changesDatabase);
  return rules.filter(({ database }) => !(database && isPlanned)).flatMap((rule) => {
    const files = changes.filter((change) => hits(rule, change));
    // The files are in the id, so a yes never counts for a file that a wider rule adds later.
    return files.length ? [{ id: `found: ${rule.name} in ${files.map(({ path }) => path).join(', ')}`, name: rule.name, risk: 'high' as const, changesDatabase: rule.database, files }] : [];
  });
}

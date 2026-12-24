import type { Evidence, ShowsResult } from '../core/proof.ts';

/** How the same page or design looked the last time lgtm took its picture. */
export type Before = { label: string; task: number; run: number; pictures: string[] };

export type Seen = { task: number; evidence: Evidence };

/**
 * An earlier try of this task comes first, because it shows what your comment changed.
 * After that comes the newest picture from a task that was finished.
 */
export function findBefore(shows: ShowsResult, now: Seen, seen: Seen[], isDone: (task: number) => boolean): Before | null {
  if (shows.kind === 'test' || !shows.pictures.length) return null;
  const older = seen.flatMap(({ task, evidence }) => {
    if (evidence.at >= now.evidence.at) return [];
    const same = evidence.shows.find(
      ({ kind, what, name, pictures }) => kind === shows.kind && what === shows.what && name === shows.name && pictures.length > 0,
    );
    return same ? [{ task, run: evidence.run, pictures: same.pictures }] : [];
  });
  const own = older.find(({ task }) => task === now.task);
  if (own) return { label: 'Last try', ...own };
  const other = shows.kind === 'page' ? older.find(({ task }) => isDone(task)) : undefined;
  return other ? { label: 'Before this task', ...other } : null;
}

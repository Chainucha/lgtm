import type { Lesson } from './lesson.ts';

const DAY_MS = 24 * 3_600_000;
/** The pictures of a task stay this long after the last line of its history. */
export const PICTURES_KEPT_DAYS = 30;
/** A lesson that no task got for so long is proposed, but only when this many tasks ran in its project meanwhile. */
export const UNUSED_DAYS = 90;
const FEWEST_TASKS = 10;

/** `untold` means that the wiki has not heard the newest about it. `lastGiven` is null when no task got it yet. */
export type KeptLesson = Lesson & { untold: boolean; lastGiven: number | null };
/** `firstGiven` is when lgtm first kept which lessons a task got, and `started` says how many tasks of a project began since a time. */
export type Use = { now: number; hasWiki: boolean; firstGiven: number | null; started: (project: string, since: number) => number };

/** Whether a task that ended has been quiet long enough for its pictures to go. */
export const isLongOver = (lastLine: number, now: number): boolean => now - lastLine > PICTURES_KEPT_DAYS * DAY_MS;

/**
 * Null for a lesson that stays. `useless` is one that you rejected, or that a later task showed to be out of date. `unused` is only a proposal.
 * The wiki must have heard of either, because nothing could ever correct its words about a lesson that is gone.
 */
export function pruneReason(lesson: KeptLesson, { now, hasWiki, firstGiven, started }: Use): 'useless' | 'unused' | null {
  if (hasWiki && lesson.untold) return null;
  if (lesson.state !== 'in use') return 'useless';
  // Without a first day nobody knows since when a lesson is not given.
  if (firstGiven === null) return null;
  const since = now - UNUSED_DAYS * DAY_MS;
  const last = Math.max(lesson.at, lesson.lastGiven ?? 0, firstGiven);
  return last < since && started(lesson.project, since) >= FEWEST_TASKS ? 'unused' : null;
}

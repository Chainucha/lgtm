import type { Kind, Period, TokenKind, Usual, WAITS } from '../../core/statistics.ts';
import { count, lasted } from '../words.ts';

export const KIND: Record<TokenKind, string> = {
  plan: 'Plan', do: 'Do', check: 'Check', judge: 'Judge', review: 'Review', you: 'Your check', together: 'Test together', merge: 'Merge', other: 'Other steps', help: 'Adviser and helpers',
};
export const WAIT: Record<(typeof WAITS)[number], string> = { check: 'For your check', answer: 'For your answer, or for you after a stop', queue: 'In the queue', other: 'For another task, a free place or the usage limit' };

/** A usual one and the longest, or each of a few. */
export const usualWords = (values: Usual, say: (value: number) => string = lasted): string => ('each' in values ? values.each.map(say).join(', ') : say(values.usual));
/** Of how many that is, such as "usual of 25, longest 3 h". */
export const ofWords = (values: Usual, say: (value: number) => string = lasted, most = 'longest'): string =>
  'each' in values ? (values.of === 1 ? 'the only task' : `each of ${values.of} tasks`) : `usual of ${values.of}, ${most} ${say(values.most)}`;

/** How many first reviews found something that had to be fixed. */
export function firstReviews(tries: { kind: Kind; tasks: number; first: number }[]): string | null {
  const reviews = tries.find(({ kind, tasks }) => kind === 'review' && tasks > 0);
  if (!reviews) return null;
  const found = reviews.tasks - reviews.first;
  return `${found || 'None'} of ${count(reviews.tasks, 'first review')} found something that had to be fixed.`;
}

export type Chosen = { project: string | null; days: Period };

/** What you chose, in the address, such as `#/statistics?project=shop&days=30`. */
export function readChosen(hash: string): Chosen {
  const query = new URLSearchParams(/\?(.*)$/.exec(hash)?.[1]);
  const days = query.get('days');
  return { project: query.get('project'), days: days === '30' ? 30 : days === '90' ? 90 : null };
}
export function queryOf({ project, days }: Chosen): string {
  const query = new URLSearchParams({ ...(project !== null && { project }), ...(days !== null && { days: String(days) }) }).toString();
  return query && `?${query}`;
}

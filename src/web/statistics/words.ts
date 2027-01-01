import type { Landed, Period, Statistics, TokenKind, Tries, Usual, WAITS } from '../../core/statistics.ts';
import { count, lasted } from '../words.ts';

const LIST = new Intl.ListFormat('en-GB');

export const KIND: Record<TokenKind, string> = {
  plan: 'Plan', do: 'Do', check: 'Check', judge: 'Judge', review: 'Review', you: 'Your check', together: 'Test together', merge: 'Merge', other: 'Other steps', help: 'Adviser and helpers',
};
export const WAIT: Record<(typeof WAITS)[number], string> = { check: 'For your check', answer: 'For your answer, or for you after a stop', queue: 'In the queue', other: 'For something else, such as another task, the usage limit or GitHub' };

/** A usual one and the longest, or each of a few. */
export const usualWords = (values: Usual, say: (value: number) => string = lasted): string => ('each' in values ? values.each.map(say).join(', ') : say(values.usual));
/** Of how many that is, such as "usual of 25, longest 3 h". */
export const ofWords = (values: Usual, say: (value: number) => string = lasted, most = 'longest'): string =>
  'each' in values ? (values.of === 1 ? 'the only task' : `each of ${values.of} tasks`) : `usual of ${values.of}, ${most} ${say(values.most)}`;

/** What became of `n` tasks that are done. The pull request can be merged by now, and lgtm does not look at it any more. */
const LANDED_WORDS: Record<Landed, (n: number) => string> = {
  merged: (n) => `${n} ${n === 1 ? 'is' : 'are'} merged`,
  open: (n) => `${n} ended with an open pull request`,
  nothing: (n) => `${n} had nothing left to merge`,
  hand: (n) => `${n} ${n === 1 ? 'was' : 'were'} yours to merge`,
};

export function doneWords({ all, done, landed, notPicked }: Statistics['ended']): string {
  const without = all - done;
  const ways = (Object.keys(LANDED_WORDS) as Landed[]).filter((how) => landed[how] > 0).map((how) => LANDED_WORDS[how](landed[how]));
  return [
    done > 0 && (landed.merged === done ? (done === 1 ? 'It is merged.' : 'All are merged.') : `${LIST.format(ways)}.`),
    without > 0 && `${without}${done ? ' more' : ''} ended without being done${notPicked ? `, ${notPicked} of them as an attempt that you did not pick` : ''}.`,
  ].filter(Boolean).join(' ');
}

/** How many first reviews found something that had to be fixed. */
export function firstReviews(tries: Tries[]): string | null {
  const reviews = tries.find(({ kind }) => kind === 'review')?.judged;
  if (!reviews?.tasks) return null;
  const found = reviews.tasks - reviews.first;
  return `${found || 'None'} of ${count(reviews.tasks, 'first review')} found something that had to be fixed.`;
}

/** Says why some steps have no number of fixes, because a 0 there would look like perfect work. */
export function fixWords(tries: Tries[]): string {
  const makers = tries.filter(({ judged }) => !judged).map(({ kind }) => KIND[kind]);
  const why = makers.length === 1 ? 'makes the work and judges nothing, so it has' : 'make the work and judge nothing, so they have';
  return `A fix counts at the step that asked for it.${makers.length ? ` ${LIST.format(makers)} ${why} no number for that.` : ''}`;
}

/** How many of the tasks that used tokens have a whole count, or '' while none has one. */
export function countedWords(counted: number, tasks: number): string {
  if (!tasks) return 'None of these tasks used tokens.';
  if (!counted) return '';
  if (counted === tasks) return `lgtm has a whole count of ${tasks === 1 ? 'the only task' : `all ${tasks} tasks`} that used tokens.`;
  return `lgtm has a whole count of ${counted} of the ${tasks} tasks that used tokens, and only ${counted === 1 ? 'that one is' : 'those are'} in here.`;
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

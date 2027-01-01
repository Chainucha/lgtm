import { type ErrorLines, errorLinesOf, isLessError, isSameError } from './error-lines.ts';
import type { Rounds } from './loop.ts';
import { type Evidence, judge } from './proof.ts';
import type { Decision } from './task.ts';

/**
 * One thing that kept a round from its goal. The names are compared with those of other rounds, and never the whole output.
 * `errors` is what the output of a check says, when it names no test. `says` is the reason of a code review in one sentence.
 * `folder` means that the files changed after the checks, or while they ran, so nobody saw one and the same version.
 */
export type Failure = { kind: 'check' | 'test' | 'picture' | 'decision' | 'review' | 'folder'; name: string; says?: string; errors?: ErrorLines };

/**
 * A round that failed. `number` counts from 1, and again from 1 after you looked. `step` is the one that failed, and `did` is what the worker said it did.
 * `advice` is there when lgtm asked the adviser after this round. Null means that none came, and then lgtm may ask again.
 */
export type Round = { number: number; at: number; step: string; failed: Failure[]; did: string; commit?: string; advice?: string | null };

/** `same again` means that the adviser helped with it before. `no adviser` means that the team does not ask it. */
export type Next = 'go on' | 'ask' | 'used up' | 'same again' | 'no adviser';

/** The last safety of a loop on auto, when neither its failures nor its limit of tokens stopped it. */
export const MOST_ON_AUTO = 30;

/** Which round it is, inside a sentence. */
export const roundName = ({ number, of }: { number: number; of: Rounds }): string => (of === 'auto' ? `round ${number}` : `round ${number} of ${of}`);
/** The same where it stands alone, so that it says how the loop ends. */
export const roundTitle = ({ number, of }: { number: number; of: Rounds }): string => (of === 'auto' ? `Round ${number}, auto` : `Round ${number} of ${of}`);

/** What is missing until the goal is reached, as lgtm saw it. Code review comes on top of this. An empty list means that the checks and every decision are fine. */
export function missing(decisions: Decision[], evidence: Evidence, versionNow = evidence.version): Failure[] {
  const { checks, shows, steady, version } = evidence;
  const broken = checks.filter(({ ok }) => !ok);
  const unnamed = broken.filter(({ tests }) => !tests?.names?.length);
  const pictures = shows.filter(({ kind, result }) => kind !== 'test' && result === 'failed');
  const isFine = !broken.length && !pictures.length;
  const open = judge(decisions, evidence, versionNow).filter(({ decision, verdict, shows }) =>
    // Without a list of tests nobody can say that the named one is missing.
    (verdict === 'claim only' && decision.answers === undefined && !(shows.length && unnamed.length)) || (verdict === 'check failed' && isFine));
  const all: Failure[] = [
    ...unnamed.map(({ name, end, errors = errorLinesOf(end) }): Failure => ({ kind: 'check', name, errors })),
    ...[...new Set(broken.flatMap(({ tests }) => tests?.names ?? []))].map((name): Failure => ({ kind: 'test', name })),
    ...pictures.map(({ kind, what }): Failure => ({ kind: 'picture', name: `${kind} ${what}` })),
    ...open.map(({ decision }): Failure => ({ kind: 'decision', name: `${decisions.indexOf(decision) + 1}. ${decision.text.split('\n')[0]}` })),
  ];
  return steady && version === versionNow ? all : [...all, { kind: 'folder', name: steady ? 'Files changed after the checks' : 'Files changed while the checks ran' }];
}

const isReview = ({ failed }: Round) => failed.some(({ kind }) => kind === 'review');
const hasName = (one: Failure, other: Failure) => one.kind === other.kind && one.name === other.name;
const isSame = (one: Failure, other: Failure) => hasName(one, other) && (!one.errors || !other.errors || isSameError(one.errors, other.errors));
const has = ({ failed }: Round, one: Failure) => failed.some((other) => isSame(one, other));

/** Fewer things fail or a check names fewer errors, and nothing new does. After a failed code review all checks passed, so any that fails now is new. */
function isProgress(before: Round, now: Round): boolean {
  const pairs = now.failed.map((one) => ({ one, old: before.failed.find((other) => hasName(one, other)) }));
  if (pairs.some(({ old }) => !old)) return false;
  if (now.failed.length < before.failed.length) return true;
  const isLess = ({ one, old }: (typeof pairs)[number]) => !!one.errors && !!old?.errors && isLessError(old.errors, one.errors);
  return pairs.some(isLess) && pairs.every((pair) => isLess(pair) || isSame(pair.one, pair.old!));
}
const isEqual = (one: Round, other: Round) => one.failed.length === other.failed.length && one.failed.every((failure) => has(other, failure));
const shares = (one: Round, other: Round) => one.failed.some((failure) => has(other, failure));

/**
 * Nobody can tell whether two reviews found the same, and a later one often finds other faults that are real. So they never stop the loop.
 * After each two in a row the adviser helps, and this counts those since it did last.
 */
function failedReviews(rounds: Round[]): number {
  const since = rounds.findLastIndex((round, i) => !isReview(round) || (i < rounds.length - 1 && typeof round.advice === 'string'));
  return rounds.length - 1 - since;
}

/** What comes after the last of these rounds, which failed. `rounds` holds those since you last looked, and `most` is how many the loop may have. */
export function afterRound(rounds: Round[], most: Rounds, adviser: boolean): Next {
  if (rounds.length >= (most === 'auto' ? MOST_ON_AUTO : most)) return 'used up';
  const now = rounds.at(-1)!;
  const before = rounds.slice(0, -1);
  if (isReview(now)) return adviser && failedReviews(rounds) >= 2 ? 'ask' : 'go on';
  const isStuck = before.length > 0 && !isProgress(before.at(-1)!, now);
  if (!isStuck && !before.some((one) => isEqual(one, now))) return 'go on';
  if (!adviser) return 'no adviser';
  return before.some((one) => typeof one.advice === 'string' && shares(one, now)) ? 'same again' : 'ask';
}

const NAMED = 8;
const WORDS: Record<Failure['kind'], (name: string, says?: string) => string> = {
  check: (name) => name,
  test: (name) => `the test "${name}"`,
  picture: (name) => name,
  decision: (name) => `no proof for decision ${name}`,
  review: (name, says) => (says ? `${name}: ${says}` : name),
  folder: (name) => name.toLowerCase(),
};

/** What failed, in one line. A long list is cut, and says so. */
export function failedWords(failed: Failure[], most = NAMED): string {
  const words = failed.slice(0, most).map(({ kind, name, says }) => WORDS[kind](name, says));
  return [...words, ...(failed.length > most ? [`and ${failed.length - most} more`] : [])].join(', ');
}

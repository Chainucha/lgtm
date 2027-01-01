import { type Evidence, judge } from './proof.ts';
import type { Decision } from './task.ts';

/**
 * One thing that kept a round from its goal. The names are compared with those of other rounds, and never the whole output.
 * `says` is the message of a check that names no test, without what differs by chance. For a code review it is the reason in one sentence.
 * `folder` means that the files changed after the checks, or while they ran, so nobody saw one and the same version.
 */
export type Failure = { kind: 'check' | 'test' | 'picture' | 'decision' | 'review' | 'folder'; name: string; says?: string };

/**
 * A round that failed. `number` counts from 1, and again from 1 after you looked. `step` is the one that failed, and `did` is what the worker said it did.
 * `advice` is there when lgtm asked the adviser after this round. Null means that none came, and then lgtm may ask again.
 */
export type Round = { number: number; at: number; step: string; failed: Failure[]; did: string; commit?: string; advice?: string | null };

/** `same again` means that the adviser helped with it before. `no adviser` means that the team does not ask it. */
export type Next = 'go on' | 'ask' | 'used up' | 'same again' | 'no adviser';

const LONGEST_MESSAGE = 600;

/** A message without what differs between two runs of the same failure: colours, temporary folders, ids, numbers, times and ports. */
export const plainMessage = (text: string): string =>
  text
    .replace(/\u001B\[[\d;]*[A-Za-z]/g, '')
    .replace(/(?:[a-z]:)?[\\/][^\s"'`()]*?(?:[\\/](?:temp|tmp)|var[\\/]folders)[\\/][^\s"'`():]*/gi, '<temp>')
    .replace(/[\\/]tmp[\\/][^\s"'`():]*/gi, '<temp>')
    .replace(/\b(?=[a-f]*\d)[0-9a-f]{7,}(?:-[0-9a-f]{4,})*\b/gi, '<id>')
    .replace(/\d{4}-\d\d-\d\dT[\d:.]+Z?/g, '<time>')
    .replace(/(?<![A-Za-z_\d])\d+(?:[.,:]\d+)*(?:\s*(?:ms|s|min|m)\b)?/g, '<n>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(-LONGEST_MESSAGE);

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
    ...unnamed.map(({ name, end }): Failure => ({ kind: 'check', name, says: plainMessage(end) })),
    ...[...new Set(broken.flatMap(({ tests }) => tests?.names ?? []))].map((name): Failure => ({ kind: 'test', name })),
    ...pictures.map(({ kind, what }): Failure => ({ kind: 'picture', name: `${kind} ${what}` })),
    ...open.map(({ decision }): Failure => ({ kind: 'decision', name: `${decisions.indexOf(decision) + 1}. ${decision.text.split('\n')[0]}` })),
  ];
  return steady && version === versionNow ? all : [...all, { kind: 'folder', name: steady ? 'Files changed after the checks' : 'Files changed while the checks ran' }];
}

const isReview = ({ failed }: Round) => failed.some(({ kind }) => kind === 'review');
const has = ({ failed }: Round, one: Failure, withWords: boolean) =>
  failed.some(({ kind, name, says }) => kind === one.kind && name === one.name && (!withWords || kind !== 'check' || says === one.says));

/** Fewer things fail and nothing new does, or all checks pass now and only the code review failed. */
function isProgress(before: Round, now: Round): boolean {
  if (isReview(before) || isReview(now)) return !isReview(before);
  return now.failed.length < before.failed.length && now.failed.every((one) => has(before, one, false));
}
/** Nobody can tell whether two reviews found the same, so they never count as equal here. Two in a row are no progress. */
const isEqual = (one: Round, other: Round) => !isReview(one) && one.failed.length === other.failed.length && one.failed.every((failure) => has(other, failure, true));
const shares = (one: Round, other: Round) => one.failed.some((failure) => has(other, failure, true));

/** What comes after the last of these rounds, which failed. `rounds` holds those since you last looked, and `most` is how many there may be. */
export function afterRound(rounds: Round[], most: number, adviser: boolean): Next {
  if (rounds.length >= most) return 'used up';
  const now = rounds.at(-1)!;
  const before = rounds.slice(0, -1);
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

import { type ErrorLines, errorLinesOf, isLessError, isSameError } from './error-lines.ts';
import { type Help, hasCome, LADDER, type Rung, wasAsked } from './help.ts';
import type { Rounds } from './loop.ts';
import { type Evidence, judge } from './proof.ts';
import type { Decision } from './task.ts';

/**
 * One thing that kept a round from its goal. The names are compared with those of other rounds, and never the whole output.
 * `errors` is what the output of a check says, when it names no test. `says` is the reason of a code review in one sentence, or what the agent found that judged a criterion.
 * `folder` means that the files changed after the checks, or while they ran, so nobody saw one and the same version.
 */
export type Failure = { kind: 'check' | 'test' | 'picture' | 'decision' | 'criterion' | 'review' | 'folder'; name: string; says?: string; errors?: ErrorLines };

/**
 * A round that failed. `number` counts from 1, and again from 1 after you looked. `step` is the one that failed, and `did` is what the worker said it did.
 * `help` is there when lgtm asked for help after this round. `leftOut` names the help that it skipped there, because its agent is not installed, and `noFacts` that it skipped the researcher, because there was nothing to look up.
 * `advice` is what an older lgtm kept in the place of `help`, when it knew only the adviser. Null means that none came.
 */
export type Round = { number: number; at: number; step: string; failed: Failure[]; did: string; commit?: string; help?: Help; leftOut?: Rung[]; noFacts?: true; advice?: string | null };

/**
 * One of the ladder means that lgtm asks that now. `same again` means that nothing is left to ask about it, and `nobody` that no agent was there to ask.
 * `no adviser` means that the team wants no help.
 */
export type Next = 'go on' | Rung | 'used up' | 'same again' | 'nobody' | 'no adviser';
/** `had` is what lgtm asked about the same failure before, and `leftOut` what it would have asked now, but its agent is not installed. `noFacts` means that it was the turn of the researcher, and nothing in the failure can be looked up. */
export type After = { next: Next; had: Rung[]; leftOut: Rung[]; noFacts?: true };

export const isRung = (next: Next): next is Rung => LADDER.some((rung) => rung === next);

/** What lgtm asked after this round, also when an older one kept it. */
export function helpOf({ help, advice }: Pick<Round, 'help' | 'advice'>): Help | undefined {
  if (help || advice === undefined) return help;
  return { rung: 'adviser', answers: [advice === null ? { none: 'No advice came' } : { text: advice }] };
}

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

const ofChecks: Failure['kind'][] = ['check', 'test', 'picture', 'decision'];
/** The checks failed before and pass now, so the agent that judges could look. What it finds then was not seen in the round before, and is not new. */
const isJudgedNow = (before: Round, now: Round) =>
  now.failed.every(({ kind }) => kind === 'criterion') && before.failed.some(({ kind }) => ofChecks.includes(kind)) && !before.failed.some(({ kind }) => kind === 'criterion');

/** Fewer things fail or a check names fewer errors, and nothing new does. After a failed code review all checks passed, so any that fails now is new. */
function isProgress(before: Round, now: Round): boolean {
  if (isJudgedNow(before, now)) return true;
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
  const helped = (round: Round) => { const help = helpOf(round); return !!help && hasCome(help); };
  const since = rounds.findLastIndex((round, i) => !isReview(round) || (i < rounds.length - 1 && helped(round)));
  return rounds.length - 1 - since;
}

/** What lgtm asked about one of the failures of `now`. Help that came late or not at all counts too, so that a loop never asks the same for ever. */
function askedBefore(before: Round[], now: Round): Rung[] {
  const all = before.filter((one) => shares(one, now)).map(helpOf).filter((help) => help !== undefined && wasAsked(help));
  return LADDER.filter((rung) => all.some((help) => help?.rung === rung));
}

/**
 * What comes after the last of these rounds, which failed. `rounds` holds those since you last looked, and `most` is how many the loop may have.
 * `adviser` is false for a team that wants no help, and `notInstalled` names the help whose agent is not installed.
 * `hasFacts` is false when the output of the checks has nothing that can be looked up. Any other failure is only about the project.
 */
export function afterRound(rounds: Round[], most: Rounds, adviser: boolean, notInstalled: Rung[] = [], hasFacts = true): After {
  const just = (next: Next): After => ({ next, had: [], leftOut: [] });
  if (rounds.length >= (most === 'auto' ? MOST_ON_AUTO : most)) return just('used up');
  const now = rounds.at(-1)!;
  const before = rounds.slice(0, -1);
  if (isReview(now)) {
    if (!adviser || failedReviews(rounds) < 2) return just('go on');
    return notInstalled.includes('adviser') ? { next: 'go on', had: [], leftOut: ['adviser'] } : just('adviser');
  }
  const isStuck = before.length > 0 && !isProgress(before.at(-1)!, now);
  if (!isStuck && !before.some((one) => isEqual(one, now))) return just('go on');
  if (!adviser) return just('no adviser');
  const had = askedBefore(before, now);
  const canLookUp = hasFacts && now.failed.some(({ kind }) => kind === 'check' || kind === 'test');
  const left = LADDER.filter((rung) => !had.includes(rung) && (rung !== 'researcher' || canLookUp));
  const next = left.find((rung) => !notInstalled.includes(rung));
  const noFacts = !canLookUp && !had.includes('researcher') && next !== 'adviser';
  return { next: next ?? (had.length ? 'same again' : 'nobody'), had, leftOut: next ? left.slice(0, left.indexOf(next)) : left, ...(noFacts && { noFacts }) };
}

const NAMED = 8;
const WORDS: Record<Failure['kind'], (name: string, says?: string) => string> = {
  check: (name) => name,
  test: (name) => `the test "${name}"`,
  picture: (name) => name,
  decision: (name) => `no proof for decision ${name}`,
  criterion: (name, says) => `criterion ${name}${says ? `: ${says}` : ''}`,
  review: (name, says) => (says ? `${name}: ${says}` : name),
  folder: (name) => name.toLowerCase(),
};

/** What failed, in one line. A long list is cut, and says so. */
export function failedWords(failed: Failure[], most = NAMED): string {
  const words = failed.slice(0, most).map(({ kind, name, says }) => WORDS[kind](name, says));
  return [...words, ...(failed.length > most ? [`and ${failed.length - most} more`] : [])].join(', ');
}

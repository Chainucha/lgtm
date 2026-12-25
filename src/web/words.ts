import type { Alert } from '../core/alert.ts';
import type { Judged, Verdict } from '../core/proof.ts';
import type { MergeTrouble } from '../folders/merge.ts';

export const ALERT_TEXT: Record<Alert, string> = { red: 'text-red', amber: 'text-amber', grey: 'text-soft' };

export const VERDICT: Record<Verdict, { label: string; tone: string }> = {
  proven: { label: 'Proven by lgtm', tone: 'text-soft' },
  'yours to judge': { label: 'Yours to judge', tone: 'text-text' },
  'claim only': { label: 'Claim only, no proof', tone: 'text-amber' },
  'check failed': { label: 'Check failed', tone: 'text-red' },
};

type Verdictish = Pick<Judged, 'verdict' | 'outOfDate'>;

/** What needs your eyes most comes first. */
const ORDER: Verdict[] = ['check failed', 'claim only', 'yours to judge', 'proven'];
export const byNeed = <T extends Verdictish>(decisions: T[]) =>
  [...decisions].sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict) || Number(b.outOfDate) - Number(a.outOfDate));

export const lacksProof = ({ verdict, outOfDate }: Verdictish) => outOfDate || verdict === 'claim only' || verdict === 'check failed';
export const isProven = ({ verdict, outOfDate }: Verdictish) => verdict === 'proven' && !outOfDate;

export function provenLine(decisions: Verdictish[]): string {
  const proven = decisions.filter(isProven).length;
  if (proven === decisions.length) return decisions.length === 1 ? 'Proven by lgtm' : `All ${proven} proven by lgtm`;
  return `${proven} of ${decisions.length} proven by lgtm`;
}

const NAMED = 5;
const named = (files: string[]) => (files.length > NAMED ? `${files.slice(0, NAMED).join(', ')} and ${files.length - NAMED} more` : files.join(', '));

export const troubleLine = ({ into, clash, unsaved, folder }: MergeTrouble): string =>
  [
    clash.length && `This work and ${into} change the same lines in ${named(clash)}. Ask Claude to merge ${into} into this work before you say yes.`,
    unsaved.length && `A merge would overwrite unsaved work in ${folder}: ${named(unsaved)}. Commit or undo it first.`,
  ].filter(Boolean).join(' ');

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The first line says what was decided. The other lines are the details. */
export function splitDecision(text: string): { title: string; details: string } {
  const [title = '', ...details] = text.trim().split('\n');
  return { title: title.trim(), details: details.join('\n').trim() };
}

const MINUTE = 60_000;
export function ago(since: number, now: number): string {
  const minutes = Math.floor((now - since) / MINUTE);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h`;
  return count(Math.floor(hours / 24), 'day');
}

/** How long something took. Below a minute nobody needs the seconds. */
export function lasted(ms: number): string {
  const minutes = Math.round(ms / MINUTE);
  if (minutes < 1) return 'under a minute';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours < 24) return rest ? `${hours} h ${rest} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  return hours % 24 ? `${count(days, 'day')} ${hours % 24} h` : count(days, 'day');
}

export const heardFrom = (at: number, now: number) => (now - at < MINUTE ? 'heard from just now' : `heard from ${ago(at, now)} ago`);

/** Who does a step, as a person would say it. */
export const whoIs = (who: string) => ({ main: 'Your terminal', you: 'You' })[who] ?? who;

const clock = { hour: '2-digit', minute: '2-digit' } as const;
export function timeOf(at: number, now = Date.now()): string {
  const date = new Date(at);
  const time = date.toLocaleTimeString('en-GB', clock);
  return date.toDateString() === new Date(now).toDateString() ? time : `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${time}`;
}

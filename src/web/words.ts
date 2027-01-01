import type { Alert } from '../core/alert.ts';
import { isUnproven, type Judged, type Verdict } from '../core/proof.ts';
import type { Uses } from '../store/lessons.ts';

export const ALERT_TEXT: Record<Alert, string> = { red: 'text-red', amber: 'text-amber', grey: 'text-soft' };

export const VERDICT: Record<Verdict, { label: string; tone: string }> = {
  proven: { label: 'Proven by lgtm', tone: 'text-soft' },
  'yours to judge': { label: 'Yours to judge', tone: 'text-text' },
  'claim only': { label: 'Claim only, no proof', tone: 'text-amber' },
  'check failed': { label: 'Check failed', tone: 'text-red' },
  met: { label: 'Met, as an agent judged', tone: 'text-text' },
  'not met': { label: 'Not met, as an agent judged', tone: 'text-red' },
  'cannot tell': { label: 'An agent could not tell', tone: 'text-amber' },
  'not judged': { label: 'No agent judged it yet', tone: 'text-amber' },
};

type Verdictish = Pick<Judged, 'verdict' | 'outOfDate'>;

/** What needs your eyes most comes first. */
const ORDER: Verdict[] = ['check failed', 'not met', 'claim only', 'cannot tell', 'not judged', 'yours to judge', 'met', 'proven'];
export const byNeed = <T extends Verdictish>(decisions: T[]) =>
  [...decisions].sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict) || Number(b.outOfDate) - Number(a.outOfDate));

export const lacksProof = ({ verdict, outOfDate }: Verdictish) => outOfDate || isUnproven(verdict);
export const isProven = ({ verdict, outOfDate }: Verdictish) => verdict === 'proven' && !outOfDate;

export function provenLine(decisions: Verdictish[]): string {
  const proven = decisions.filter(isProven).length;
  if (proven === decisions.length) return decisions.length === 1 ? 'Proven by lgtm' : `All ${proven} proven by lgtm`;
  return `${proven} of ${decisions.length} proven by lgtm`;
}

const NAMED = 5;
export const named = (files: string[]) => (files.length > NAMED ? `${files.slice(0, NAMED).join(', ')} and ${files.length - NAMED} more` : files.join(', '));

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export const givenLine = ({ tasks, reworked }: Uses) => `Given to ${count(tasks, 'task')}, ${reworked || 'none'} needed rework`;

/** The first line says what was decided. The other lines are the details. */
export function splitDecision(text: string): { title: string; details: string } {
  const [title = '', ...details] = text.trim().split('\n');
  return { title: title.trim(), details: details.join('\n').trim() };
}

const UNITS = ['KB', 'MB', 'GB', 'TB'];
/** How much room something takes. Below 10 one digit after the point still says something. */
export function bytesText(bytes: number): string {
  if (!bytes) return 'nothing';
  let size = bytes / 1024;
  let unit = 0;
  for (; size >= 999.5 && unit < UNITS.length - 1; unit++) size /= 1024;
  return `${size < 9.95 && unit > 0 ? size.toFixed(1) : Math.max(1, Math.round(size))} ${UNITS[unit]}`;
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

/** "5 February", with the year when that is not this one. */
export const dayOf = (at: number, now = Date.now()): string =>
  new Date(at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(new Date(at).getFullYear() !== new Date(now).getFullYear() && { year: 'numeric' }) });

const clock = { hour: '2-digit', minute: '2-digit' } as const;
export function timeOf(at: number, now = Date.now()): string {
  const date = new Date(at);
  const time = date.toLocaleTimeString('en-GB', clock);
  return date.toDateString() === new Date(now).toDateString() ? time : `${date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}, ${time}`;
}

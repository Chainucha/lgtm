import type { Alert } from '../core/alert.ts';
import type { Judged, Verdict } from '../core/proof.ts';

export const ALERT_TEXT: Record<Alert, string> = { red: 'text-red', amber: 'text-amber', grey: 'text-soft' };

export const VERDICT: Record<Verdict, { label: string; tone: string }> = {
  proven: { label: 'Proven by lgtm', tone: 'text-soft' },
  'yours to judge': { label: 'Yours to judge', tone: 'text-text' },
  'claim only': { label: 'Claim only, no proof', tone: 'text-amber' },
  'check failed': { label: 'Check failed', tone: 'text-red' },
};

/** What needs your eyes most comes first. */
const ORDER: Verdict[] = ['check failed', 'claim only', 'yours to judge', 'proven'];
export const byNeed = (decisions: Judged[]) =>
  [...decisions].sort((a, b) => ORDER.indexOf(a.verdict) - ORDER.indexOf(b.verdict) || Number(b.outOfDate) - Number(a.outOfDate));

export const lacksProof = ({ verdict, outOfDate }: Judged) => outOfDate || verdict === 'claim only' || verdict === 'check failed';

export const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

import type { Judged } from '../../core/proof.ts';
import { VERDICT } from '../words.ts';

/** `calm` is for a task that doesn't need you yet. Then nothing here is an alarm. */
export function VerdictText({ verdict, outOfDate, calm }: Pick<Judged, 'verdict' | 'outOfDate'> & { calm: boolean }) {
  const text = outOfDate ? `${VERDICT[verdict].label}, but the code changed since` : VERDICT[verdict].label;
  return <span className={calm ? 'text-soft' : outOfDate ? 'text-amber' : VERDICT[verdict].tone}>{text}</span>;
}

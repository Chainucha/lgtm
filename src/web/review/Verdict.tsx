import type { Judged } from '../../core/proof.ts';
import { VERDICT } from '../words.ts';

export function VerdictText({ verdict, outOfDate }: Pick<Judged, 'verdict' | 'outOfDate'>) {
  if (outOfDate) return <span className="text-amber">{VERDICT[verdict].label}, but the code changed since</span>;
  return <span className={VERDICT[verdict].tone}>{VERDICT[verdict].label}</span>;
}

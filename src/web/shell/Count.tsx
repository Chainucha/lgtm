import type { Alert } from '../../core/alert.ts';

/** How much needs you. It is gone at 0. */
export function Count({ n, alert }: { n: number; alert: Alert }) {
  if (!n) return null;
  return (
    <span className={`inline-flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 text-[13px] font-bold text-primary-foreground tabular-nums ${alert === 'red' ? 'bg-red' : 'bg-amber'}`}>
      <span key={n} aria-hidden className="count-in">{n}</span>
      <span className="sr-only">{n === 1 ? '1 needs you' : `${n} need you`}</span>
    </span>
  );
}

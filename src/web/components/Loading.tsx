import { useSlow } from '../api.ts';

export function Loading() {
  if (!useSlow(true)) return null;
  return (
    <div className="space-y-3">
      <span className="sr-only">Loading</span>
      {[1, 2, 3].map((one) => <div key={one} className="h-20 rounded-md bg-panel motion-safe:animate-pulse" />)}
    </div>
  );
}

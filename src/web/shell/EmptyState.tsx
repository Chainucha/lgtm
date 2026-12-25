import type { ReactNode } from 'react';
import { useSlow } from '../api.ts';

const Ghost = () => (
  <div className="h-24 space-y-3 rounded-lg bg-raised p-4">
    <div className="h-2.5 w-1/3 rounded-full bg-line" />
    <div className="h-2.5 w-4/5 rounded-full bg-faint" />
  </div>
);

/** The shapes of what will come. A short wait shows nothing. */
export function GhostCards() {
  if (!useSlow(true)) return null;
  return (
    <div role="status" className="flex flex-wrap justify-center gap-10 p-6 motion-safe:animate-pulse">
      <span className="sr-only">Loading</span>
      {[0, 1].map((lane) => <div key={lane} aria-hidden className="w-88 space-y-4 rounded-xl bg-well p-4"><Ghost /><Ghost /></div>)}
    </div>
  );
}

export const EmptyState = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="relative mx-auto max-w-md flex-1 px-6 pt-16 text-center">
    <div aria-hidden className="absolute inset-x-0 top-6 space-y-4 px-6 [mask-image:linear-gradient(black,transparent_80%)] opacity-40"><Ghost /><Ghost /><Ghost /></div>
    <div className="relative space-y-2 rounded-xl border border-line bg-header p-6 shadow-float">
      <p className="text-[20px] leading-[26px] font-bold">{title}</p>
      <div className="text-soft">{children}</div>
    </div>
  </div>
);

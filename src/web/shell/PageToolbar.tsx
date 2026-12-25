import type { ReactNode } from 'react';

/** Left: how you look at the page. Right: what you can do. */
export const PageToolbar = ({ left, right }: { left: ReactNode; right: ReactNode }) => (
  <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-faint px-4 py-1.5">
    {left}
    <div className="ml-auto flex items-center gap-2">{right}</div>
  </div>
);

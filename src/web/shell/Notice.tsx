import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';

/** One line under the header, for something that concerns the whole page. */
export const Notice = ({ tone, children }: { tone: 'red' | 'amber'; children: ReactNode }) => (
  <p role={tone === 'red' ? 'alert' : 'status'} className={`flex shrink-0 items-center gap-2 border-b border-faint bg-panel px-4 py-2 ${tone === 'red' ? 'text-red' : 'text-amber'}`}>
    <TriangleAlert aria-hidden className="size-4 shrink-0" />
    <span>{children}</span>
  </p>
);

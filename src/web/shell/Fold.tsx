import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';

/** Rows that can wait, behind one line. A few of them stand between lines of their own. */
export const Fold = ({ title, id, className = '', children }: { title: string; id?: string; className?: string; children: ReactNode }) => (
  <details className="group/fold">
    <summary id={id} className="flex h-12 list-none items-center justify-between gap-3 text-label text-soft [&::-webkit-details-marker]:hidden"><span className="truncate">{title}</span><ChevronDown aria-hidden className="size-4 shrink-0 group-open/fold:rotate-180" /></summary>
    <ul className={`pb-3 ${className}`}>{children}</ul>
  </details>
);

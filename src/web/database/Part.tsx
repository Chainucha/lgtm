import type { ReactNode } from 'react';

export const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <section aria-label={title} className="space-y-3">
    <h2 className="text-label font-bold">{title}</h2>
    {children}
  </section>
);

import type { LucideIcon } from 'lucide-react';
import { BLOCK } from '../shell/Blocks.tsx';
import { Arrow } from '../shell/StepRow.tsx';

type Link = { id: string; name: string; Icon: LucideIcon; look: string };

/** Steps with their names, one after the other. What does not fit goes on in the next row. */
export const Chain = ({ label, links }: { label: string; links: Link[] }) => (
  <ol aria-label={label} className="flex flex-wrap items-center gap-y-3">
    {links.map(({ id, name, Icon, look }, i) => (
      <li key={id} className={`flex items-center gap-0.5 ${i ? 'pl-0.5' : ''}`}>
        {i > 0 && <Arrow width={14} />}
        <span className={`${BLOCK} ${look} flex h-10 items-center gap-2 px-2.5 text-label`}><Icon aria-hidden className="size-4 shrink-0" />{name}</span>
      </li>
    ))}
  </ol>
);

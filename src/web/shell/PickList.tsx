import { ChevronDown } from 'lucide-react';
import { type ReactNode, useEffect, useRef } from 'react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu.tsx';

export type PickRow = { id: string; name: string; to: string; state: { text: string; tone: 'red' | 'amber' | 'soft' } };
type Props = { picks: PickRow[]; picked: string | undefined; /** What stands below them, such as a way to make a new one. */ children?: ReactNode };

const TONE = { red: 'text-red', amber: 'text-amber', soft: 'text-soft' };
const Said = ({ state: { text, tone } }: PickRow) => <span className={`block truncate text-small empty:hidden ${TONE[tone]}`}>{text}</span>;

/** The things that a page can show, beside the one it shows. */
export const PickList = ({ label, picks, picked, children }: Props & { label: string }) => (
  <aside aria-label={label} className="w-64 shrink-0 overflow-y-auto bg-panel p-4">
    <ul className="space-y-1">
      {picks.map((pick) => (
        <li key={pick.id}>
          <a href={pick.to} aria-current={pick.id === picked ? 'page' : undefined} className="block rounded-lg px-3 py-2 hover:bg-raised focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:bg-lift">
            <span className="block truncate font-medium">{pick.name}</span>
            <Said {...pick} />
          </a>
        </li>
      ))}
    </ul>
    {children}
  </aside>
);

/** Another choice can bring a new page with a menu of its own, and the keyboard goes to that one. */
let justPicked = false;

/** The same behind the title, in a window without room for the list. */
export function PickMenu({ title, picks, picked, children }: Props & { title: string }) {
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (justPicked) trigger.current?.focus();
    justPicked = false;
  }, [picked]);
  const pickOne = (to: string) => {
    justPicked = to !== location.hash;
    location.hash = to;
  };
  return (
    <DropdownMenu modal={false}>
      <h2 className="min-w-0">
        <DropdownMenuTrigger ref={trigger} className="group/pick flex max-w-full cursor-pointer items-center gap-2 rounded-md text-title focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:min-h-11">
          <span className="truncate">{title}</span><ChevronDown aria-hidden className="size-5 shrink-0 text-soft group-data-[state=open]/pick:rotate-180" />
        </DropdownMenuTrigger>
      </h2>
      <DropdownMenuContent align="start" className="max-w-[calc(100vw-2rem)] min-w-64 border-line shadow-float">
        {picks.map((pick) => (
          <DropdownMenuItem key={pick.id} onSelect={() => pickOne(pick.to)} aria-current={pick.id === picked || undefined} className="aria-[current]:bg-lift">
            <span className="min-w-0"><span className="block truncate font-medium">{pick.name}</span><Said {...pick} /></span>
          </DropdownMenuItem>
        ))}
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

import { LocateFixed, PanelLeftClose } from 'lucide-react';
import { type MouseEvent, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { IconButton } from '../shell/IconButton.tsx';
import { StatusMark } from '../shell/StatusMark.tsx';
import { Time } from '../SessionRow.tsx';
import { Actions } from './Actions.tsx';
import type { Card } from './cards.ts';

type Props = { needs: Card[]; now: number; loud: boolean; onFind: (key: string) => void; onHide: (event: MouseEvent) => void };

/** What to do next. One item is open, the others are a click away. */
export function NeedsPanel({ needs, now, loud, onFind, onHide }: Props) {
  const [picked, setPicked] = useState<string | null>(null);
  const open = needs.find(({ key }) => key === picked) ?? needs[0];

  return (
    <aside aria-label="Needs you" className="flex h-full w-full shrink-0 flex-col bg-panel sm:w-80">
      <header className="flex h-14 shrink-0 items-center justify-between gap-2 px-4">
        <h1 className="text-[20px] leading-[26px] font-bold">{needs.length ? 'Needs you' : 'Nothing needs you'}</h1>
        <IconButton name="Hide this panel" data-hide-panel onClick={onHide}><PanelLeftClose aria-hidden /></IconButton>
      </header>
      <ul className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
        {needs.map((card) => {
          const unfolded = card === open;
          return (
            <li key={card.key} className="relative rounded-lg bg-raised p-3">
              <div className="flex items-center justify-between gap-3">
                <StatusMark mark={card.mark} alert={card.alert} text={card.status} />
                <Time at={card.item.at} now={now} className="text-dim" />
              </div>
              <h2 className={`mt-1 leading-[21px] font-medium break-words ${unfolded ? 'line-clamp-2' : ''}`}>
                {unfolded ? card.title : (
                  <button type="button" aria-expanded={false} onClick={() => setPicked(card.key)} className="block w-full cursor-pointer truncate rounded-lg text-left after:absolute after:inset-0 after:rounded-lg hover:after:bg-white/3 focus-visible:outline-none focus-visible:after:outline-2 focus-visible:after:outline-ring">{card.title}</button>
                )}
              </h2>
              {/* A closed row keeps its content in the page, so it can open without a jump. */}
              <div inert={!unfolded} className={`grid transition-[grid-template-rows] duration-180 ease-settle motion-reduce:transition-none ${unfolded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
                <div className="overflow-hidden">
                  <p className="mt-1 line-clamp-2 leading-[21px] break-words text-soft">{card.about}</p>
                  <p className="mt-1 truncate text-[13px] text-dim">{card.item.project}{card.item.kind === 'task' && `, task ${card.item.task.id}`}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-2 pb-0.5 pl-0.5">
                    <Actions card={card} loud={loud} both={false} />
                    <Button variant="outline" className="h-9" aria-label={`Find ${card.title} on the board`} onClick={() => onFind(card.key)}><LocateFixed aria-hidden />Find</Button>
                  </div>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}

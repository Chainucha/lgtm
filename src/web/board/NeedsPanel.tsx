import { LocateFixed, PanelLeftClose } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import type { TaskLine } from '../api.ts';
import { Count } from '../shell/Count.tsx';
import { IconButton } from '../shell/IconButton.tsx';
import { StatusMark } from '../shell/StatusMark.tsx';
import { Time } from '../SessionRow.tsx';
import { heardFrom } from '../words.ts';
import { Actions } from './Actions.tsx';
import type { Card } from './cards.ts';

const ALL_OPEN = 3;
const NEWS_SHOWN = 5;

type Props = { cards: Card[]; tasks: TaskLine[]; now: number; onFind: (key: string) => void; onHide: (() => void) | null };

export function NeedsPanel({ cards, tasks, now, onFind, onHide }: Props) {
  const needs = cards.filter(({ group }) => group === 'needsYou');
  const news = cards.filter(({ group }) => group === 'finished');
  const working = cards.filter(({ group }) => group === 'working').length;
  const heard = tasks.filter(({ state }) => state === 'running').flatMap(({ heardAt }) => heardAt ?? []);
  const [picked, setPicked] = useState<string | null>(null);
  const open = needs.find(({ key }) => key === picked) ?? needs[0];
  const loudest = needs.some(({ alert }) => alert === 'red') ? 'red' : 'amber';

  return (
    <aside aria-label="Needs you" className="flex h-full w-full shrink-0 flex-col border-r border-faint bg-panel sm:w-80">
      <header className="flex h-14 shrink-0 items-center gap-2 px-4">
        <h1 className="text-[20px] leading-[26px] font-bold">{needs.length ? 'Needs you' : 'Nothing needs you'}</h1>
        <Count n={needs.length} alert={loudest} />
        {onHide && <span className="ml-auto"><IconButton name="Hide this panel" onClick={onHide}><PanelLeftClose aria-hidden /></IconButton></span>}
      </header>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        {!needs.length && <p className="text-soft">You can work on something else. This board lights up when you are needed.</p>}
        <ul className="space-y-3">
          {needs.map((card, i) => {
            const unfolded = needs.length <= ALL_OPEN || card === open;
            return (
              <li key={card.key} className="relative rounded-lg bg-raised p-3 shadow-card">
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
                      <Actions card={card} loud={i === 0 || needs.length > ALL_OPEN} both={false} />
                      <Button variant="outline" className="h-9" aria-label={`Find ${card.title} on the board`} onClick={() => onFind(card.key)}><LocateFixed aria-hidden />Find</Button>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        {news.length > 0 && (
          <section className="mt-6">
            <h2 className="text-[13px] text-dim">Finished, not looked at yet</h2>
            <ul className="-mx-2 mt-1">
              {news.slice(0, NEWS_SHOWN).map((card) => (
                <li key={card.key}>
                  <button type="button" onClick={() => onFind(card.key)} className="flex h-10 w-full cursor-pointer items-center justify-between gap-3 rounded-md px-2 text-left hover:bg-raised focus-visible:outline-2 focus-visible:outline-ring">
                    <span className="truncate">{card.title}</span>
                    <Time at={card.item.at} now={now} className="text-dim" />
                  </button>
                </li>
              ))}
            </ul>
            {news.length > NEWS_SHOWN && <p className="text-[13px] text-dim">{news.length - NEWS_SHOWN} more on the board</p>}
          </section>
        )}
      </div>
      <footer className="shrink-0 border-t border-faint p-4 text-soft">
        <p>{working ? `${working} at work` : 'Nothing is at work.'}</p>
        {heard.length > 0 && <p className="text-[13px] text-dim">{heard.length > 1 ? 'The quietest task: ' : 'Task '}{heardFrom(Math.min(...heard), now)}</p>}
      </footer>
    </aside>
  );
}

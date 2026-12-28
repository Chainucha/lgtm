import { type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DropdownMenuSeparator } from '@/components/ui/dropdown-menu.tsx';
import type { SessionLine, TaskLine } from '../api.ts';
import { graphOf, heldBy } from '../graph/links.ts';
import { heldWords, HowMany } from '../Needs.tsx';
import { WorkRow } from '../SessionRow.tsx';
import { EmptyState } from '../shell/EmptyState.tsx';
import { Fold } from '../shell/Fold.tsx';
import { HeaderTools } from '../shell/HeaderTools.tsx';
import { focusRow } from '../shell/Sidebar.tsx';
import { OneOf, ShowAsList, ViewMenu } from '../shell/ViewMenu.tsx';
import { count } from '../words.ts';
import { groupWork, START } from '../work.ts';
import { areasOf, holdAreas, newsOf, type Shown, type Slot } from './bento.ts';
import { type Card, cardsOf, doingOf } from './cards.ts';
import { Tile } from './Tile.tsx';
import { useStill } from './useHeld.ts';
import { useNeedsKey } from './useKeys.ts';
import { type Look, LOOKS } from './view.ts';

type Props = { tasks: TaskLine[]; sessions: SessionLine[]; setLook: (to: Look) => void; chosen: boolean };

/** The board by importance: what needs you takes most of the room, and what can wait is a line that you open. */
export function Bento({ tasks, sessions, setLook, chosen }: Props) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const area = useRef<HTMLElement>(null);
  const still = useStill(area);
  const cards = useMemo(() => cardsOf(groupWork(tasks, sessions, now)), [tasks, sessions, now]);
  const graph = useMemo(() => graphOf(tasks), [tasks]);
  const last = useRef<Shown | null>(null);
  const shown = still && last.current ? holdAreas(last.current, cards) : areasOf(cards);
  useEffect(() => void (last.current = shown));
  useNeedsKey(area);

  // A card that goes to another area is drawn again there, and the keyboard goes with it.
  const focused = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (focused.current && document.activeElement === document.body) focusRow(focused.current);
  });

  const { large, areas } = shown;
  const news = newsOf(shown);
  const of = (wanted: (card: Card) => boolean) => cards.filter(wanted);
  const needs = of(({ group }) => group === 'needsYou');
  const atWork = of(({ group, mark }) => group === 'working' && mark !== 'waiting').length;
  const held = ({ item }: Card) => (item.kind === 'task' ? heldWords(heldBy(graph, item.task.id).length) : '');
  const tiles = (slots: Slot[]) => (
    <ul className={`grid min-h-0 flex-1 auto-rows-[minmax(9.25rem,1fr)] gap-2 overflow-y-auto ${slots.length > 2 ? 'grid-cols-2' : ''}`}>
      {slots.map(({ key, card }, i) => {
        const wide = i === 0 && slots.length > 2 && slots.length % 2 ? 'col-span-2' : '';
        return card ? <Tile key={key} card={card} now={now} held={held(card)} className={wide} /> : <li key={key} aria-hidden className={wide} />;
      })}
    </ul>
  );
  const rows = (slots: Slot[], rest: (card: Card) => string) => slots.map(({ key, card }) => (card ? <WorkRow key={key} card={card} now={now} rest={rest(card)} /> : <li key={key} aria-hidden className="h-18" />));
  const QUIET = { waiting: (n: number) => `${n} waiting`, finished: (n: number) => count(n, 'finished chat'), older: (n: number) => `${n} older` };
  const quiet = (['waiting', 'finished', 'older'] as const).filter((name) => areas[name].length);

  const tools = (
    <HeaderTools>
      <ViewMenu autoFocus={chosen}>
        <OneOf label="Group by" value="importance" options={LOOKS} onChange={setLook} />
        <DropdownMenuSeparator />
        <ShowAsList on={false} />
      </ViewMenu>
    </HeaderTools>
  );
  if (!cards.length) return <>{tools}<main className="flex min-h-0 flex-1"><h1 className="sr-only">Board</h1><EmptyState title="No work yet">{START}</EmptyState></main></>;
  // The order in the page stays the same, so the keyboard comes to what needs you first.
  const beside = large === 'needs' ? 'grid-rows-[minmax(8rem,1fr)_minmax(0,auto)]' : 'grid-rows-[auto_minmax(0,1fr)]';
  const LARGE = 'col-start-1 row-span-full';
  const SMALL = 'col-start-2 row-start-1';
  return (
    <>
      {tools}
      <main
        ref={area}
        data-large={large}
        className={`relative grid min-h-0 flex-1 grid-cols-[minmax(0,2fr)_minmax(0,1fr)] gap-3 p-3 ${quiet.length ? beside : 'grid-rows-1'}`}
        // A press says where you are now. What gets the keyboard from it is known right after.
        onPointerDownCapture={() => void (focused.current = null)}
        onFocus={(event) => void (focused.current = event.target.closest<HTMLElement>('[data-row]')?.dataset.row ?? null)}
        // With another window in front the page keeps its focus. A row that is drawn again tells nothing.
        onBlur={() => document.hasFocus() && (focused.current = null)}
      >
        <h1 className="sr-only">Board</h1>
        <Part name="needs" title={<HowMany needs={needs} />} className={large === 'needs' ? LARGE : SMALL}>{large === 'needs' && tiles(areas.needs)}</Part>
        <Part name="working" title={atWork ? `${atWork} at work` : 'Nothing is at work'} className={large === 'working' ? LARGE : SMALL}>
          {large === 'working' ? (areas.working.length ? tiles(areas.working) : <p className="m-auto max-w-80 p-4 text-center text-soft">{START}</p>) : <ul className="min-h-0 flex-1 overflow-y-auto px-2">{rows(areas.working, (card) => doingOf(card) || card.about)}</ul>}
        </Part>
        {quiet.length > 0 && (
          <Part name="quiet" title="Quiet" className="col-start-2 row-start-2">
            <div className="min-h-0 flex-1 divide-y divide-faint overflow-y-auto px-2">
              {quiet.map((name) => <Fold key={name} title={QUIET[name](areas[name].filter(({ card }) => card).length)}>{rows(areas[name], ({ about }) => about)}</Fold>)}
            </div>
          </Part>
        )}
        {news && <p role="status" className="pointer-events-none absolute inset-x-0 bottom-4 z-10 mx-auto w-fit rounded-lg border border-line bg-header px-4 py-1.5 text-label shadow-float">{news}</p>}
      </main>
    </>
  );
}

const Part = ({ name, title, className, children }: { name: string; title: ReactNode; className: string; children: ReactNode }) => (
  <section data-area={name} aria-labelledby={`area-${name}`} className={`flex min-h-0 flex-col rounded-xl bg-well p-2 ${className}`}>
    <h2 id={`area-${name}`} className="flex h-9 shrink-0 items-center gap-1 px-2 text-label">{title}</h2>
    {children}
  </section>
);

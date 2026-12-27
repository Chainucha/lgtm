import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Alert } from '../../core/alert.ts';
import type { SessionLine, TaskLine } from '../api.ts';
import { type Card, cardsOf } from '../board/cards.ts';
import { usePageKeys } from '../board/useKeys.ts';
import { graphOf, heldBy } from '../graph/links.ts';
import { heldWords, HowMany } from '../Needs.tsx';
import { Opens, Time, WHOLE } from '../SessionRow.tsx';
import { ago, ALERT_TEXT } from '../words.ts';
import { groupWork, keepOrder } from '../work.ts';
import { Count } from './Count.tsx';
import { IconButton } from './IconButton.tsx';
import { currentOf, type Page, TABS } from './pages.ts';
import { ICON } from './StatusMark.tsx';

type Props = {
  page: Page;
  /** The address of the form that Work opens in. */
  work: string;
  needs: number;
  alert: Alert;
  atWork: number;
  tasks: TaskLine[];
  sessions: SessionLine[];
  /** The task whose page is open. */
  task: number | null;
  /** When it is closed it is a narrow row of icons, without your work. */
  open: boolean;
  /** Null where the window has no room for the open one. */
  onOpen: ((open: boolean) => void) | null;
};

const LINK = 'relative flex items-center rounded-md text-label text-soft hover:bg-frame-lift hover:text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current]:text-text aria-[current=page]:bg-frame-lift';

/** Beside every page on a computer: the pages, and all work that needs you or goes on. */
export function Sidebar({ page, work, needs, alert, atWork, tasks, sessions, task, open, onOpen }: Props) {
  const Toggle = open ? PanelLeftClose : PanelLeftOpen;
  return (
    <div className={`flex shrink-0 flex-col bg-frame ${open ? 'w-64' : 'w-13'}`}>
      <div className={`flex h-12 shrink-0 items-center ${open ? 'justify-between pr-2 pl-4' : 'justify-center'}`}>
        {(open || !onOpen) && <a href={work} className={`rounded-md font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${open ? 'text-title' : 'text-label'}`}>lgtm</a>}
        {onOpen && <IconButton name={open ? 'Hide the list' : 'Show the list'} aria-expanded={open} className="text-soft" onClick={() => onOpen(!open)}><Toggle aria-hidden /></IconButton>}
      </div>
      <nav aria-label="Pages" className="shrink-0 space-y-px px-2">
        {TABS.map((tab) => {
          const isWork = tab.name === 'Work';
          return (
            <a key={tab.name} href={isWork ? work : tab.to} title={open ? undefined : tab.name} aria-current={currentOf(tab, page)} className={`${LINK} ${open ? 'h-8 gap-2.5 px-2' : 'h-9 justify-center'}`}>
              <tab.Icon aria-hidden className="size-4 shrink-0" />
              <span className={open ? 'flex-1' : 'sr-only'}>{tab.name}</span>
              {isWork && <span className={open ? 'flex' : 'absolute -top-1.5 -right-1.5 scale-80'}><Count n={needs} alert={alert} /></span>}
              {/* It asks for nothing, so it has no colour. */}
              {open && tab.name === 'Agents' && atWork > 0 && <span className="px-1.5 text-small tabular-nums">{atWork}<span className="sr-only"> at work</span></span>}
            </a>
          );
        })}
      </nav>
      {/* The list has all of it already. */}
      {open && page !== 'list' && <YourWork tasks={tasks} sessions={sessions} task={task} onWork={page === 'board' || page === 'graph'} byKey={page === 'board'} />}
    </div>
  );
}

/** While you point at the list its rows keep their place, also one that begins to need you, because a click must hit what you see. */
function useHeld(next: Card[]) {
  const [held, setHeld] = useState(false);
  const last = useRef(next);
  const groups = new Map(last.current.map(({ key, group }) => [key, group]));
  const cards = held ? keepOrder(last.current, next).map((card) => ({ ...card, group: groups.get(card.key) ?? card.group })) : next;
  useEffect(() => void (last.current = cards));
  return { cards, hold: { onPointerEnter: () => setHeld(true), onPointerLeave: () => setHeld(false) } };
}

/** `onWork`: the page itself shows what is at work. `byKey`: N goes to the next one that needs you. */
function YourWork({ tasks, sessions, task, onWork, byKey }: Pick<Props, 'tasks' | 'sessions' | 'task'> & { onWork: boolean; byKey: boolean }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const list = useRef<HTMLElement>(null);
  const loaded = tasks.length > 0;
  useEffect(() => void list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }), [task, loaded]);
  usePageKeys((event) => {
    if (!byKey || event.key.toLowerCase() !== 'n' || event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement).closest?.('textarea, input, select')) return;
    const rows = [...(list.current?.querySelectorAll<HTMLElement>('[data-needs] :is(a, button)') ?? [])];
    rows[(rows.indexOf(document.activeElement as HTMLElement) + 1) % rows.length]?.focus();
  });
  const { cards, hold } = useHeld(cardsOf(groupWork(tasks, sessions, now)));
  const needs = cards.filter(({ group }) => group === 'needsYou');
  const working = onWork ? [] : cards.filter(({ group }) => group === 'working');
  const graph = graphOf(tasks);
  const row = (card: Card) => {
    const held = card.item.kind === 'task' && card.group === 'needsYou' ? heldWords(heldBy(graph, card.item.task.id).length) : '';
    return <Row key={card.key} card={card} now={now} held={held} isOpen={card.key === `task ${task}`} />;
  };
  return (
    <nav ref={list} aria-label="Your work" className="mt-3 min-h-0 flex-1 overflow-y-auto border-t border-line px-2 pb-4" {...hold}>
      <h2 className="flex h-10 items-center gap-1 px-2 text-small font-medium"><HowMany needs={needs} /></h2>
      <ul data-needs className="space-y-px">{needs.map(row)}</ul>
      {working.length > 0 && <h2 className="mt-2 flex h-10 items-center px-2 text-small font-medium text-soft">{working.length} at work</h2>}
      <ul className="space-y-px">{working.map(row)}</ul>
    </nav>
  );
}

function Row({ card, now, held, isOpen }: { card: Card; now: number; held: string; isOpen: boolean }) {
  const { item, title, alert, mark, status } = card;
  const Icon = ICON[mark];
  return (
    <li aria-current={isOpen ? 'true' : undefined} className={`relative flex gap-2 rounded-md px-2 py-1.5 ${isOpen ? 'bg-frame-lift' : 'hover:bg-frame-lift/60'}`}>
      <span className={`flex h-4.5 w-4 shrink-0 items-center ${ALERT_TEXT[alert]}`}>{Icon && <Icon aria-hidden className="size-3.5" />}</span>
      <div className="min-w-0 flex-1">
        <div className="flex gap-2">
          <Opens card={card} label={[title, item.project, status, held, `${ago(item.at, now)} ago`].filter(Boolean).join(', ')} className={`min-w-0 flex-1 text-label ${WHOLE}`}><span className="line-clamp-2 break-words">{title}</span></Opens>
          <Time at={item.at} now={now} />
        </div>
        <p className="truncate text-small text-soft">{item.project}{alert !== 'grey' && <span className={`ml-1.5 ${ALERT_TEXT[alert]}`}>{status}</span>}</p>
        {held && <p className="truncate text-small text-soft">{held}</p>}
      </div>
    </li>
  );
}

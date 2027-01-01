import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Alert } from '../../core/alert.ts';
import type { SessionLine, TaskLine } from '../api.ts';
import { type Card, cardsOf, saysStatus } from '../board/cards.ts';
import { useHeld } from '../board/useHeld.ts';
import { useNeedsKey } from '../board/useKeys.ts';
import { graphOf, heldBy } from '../graph/links.ts';
import { heldWords, HowMany } from '../Needs.tsx';
import { Opens, Time, WHOLE } from '../SessionRow.tsx';
import { ago, ALERT_TEXT } from '../words.ts';
import { attemptsLine, contestIn, groupWork, idsOf } from '../work.ts';
import { Count } from './Count.tsx';
import { IconButton } from './IconButton.tsx';
import { currentOf, type Page, type Quiet, SETTINGS, TABS } from './pages.ts';
import { ICON } from './StatusMark.tsx';

type Props = {
  page: Page;
  /** The page itself shows all your work, so it does not stand here too. */
  pageHasAll: boolean;
  /** The address of the form that Work opens in. */
  work: string;
  needs: number;
  alert: Alert;
  quiet: Quiet;
  tasks: TaskLine[];
  sessions: SessionLine[];
  /** The task or contest whose page is open. */
  task: number | null;
  /** When it is closed it is a narrow row of icons, without your work. */
  open: boolean;
  /** Null where the window has no room for the open one. */
  onOpen: ((open: boolean) => void) | null;
};

const LINK = 'relative flex items-center rounded-md text-label text-soft hover:bg-frame-lift hover:text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current]:text-text aria-[current=page]:bg-frame-lift';

const linkIn = (open: boolean) => `${LINK} ${open ? 'h-8 gap-2.5 px-2' : 'h-9 justify-center'}`;

/** Beside every page on a computer: the pages, and all work that needs you or goes on. */
export function Sidebar({ page, pageHasAll, work, needs, alert, quiet, tasks, sessions, task, open, onOpen }: Props) {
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
          const { n = 0, hidden } = quiet[tab.name] ?? {};
          return (
            <a key={tab.name} href={isWork ? work : tab.to} title={open ? undefined : tab.name} aria-current={currentOf(tab, page)} className={linkIn(open)}>
              <tab.Icon aria-hidden className="size-4 shrink-0" />
              <span className={open ? 'flex-1' : 'sr-only'}>{tab.name}</span>
              {isWork && <span className={open ? 'flex' : 'absolute -top-1.5 -right-1.5 scale-80'}><Count n={needs} alert={alert} /></span>}
              {open && n > 0 && <span className="px-1.5 text-small tabular-nums">{n}<span className="sr-only"> {hidden}</span></span>}
            </a>
          );
        })}
      </nav>
      {open && !pageHasAll && <YourWork tasks={tasks} sessions={sessions} task={task} onWork={page === 'board' || page === 'graph'} byKey={page === 'board'} />}
      <nav aria-label="Settings" className="mt-auto flex h-14 shrink-0 flex-col justify-center border-t border-input/60 px-2">
        <a href={SETTINGS.to} title={open ? undefined : SETTINGS.name} aria-current={currentOf(SETTINGS, page)} className={linkIn(open)}>
          <SETTINGS.Icon aria-hidden className="size-4 shrink-0" />
          <span className={open ? '' : 'sr-only'}>{SETTINGS.name}</span>
        </a>
      </nav>
    </div>
  );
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
  useNeedsKey(list, byKey);
  const cards = useHeld(cardsOf(groupWork(tasks, sessions, now)), ({ group }) => group === 'needsYou' || (group === 'working' && !onWork), list);
  const needs = cards.filter(({ group }) => group === 'needsYou');
  const working = onWork ? [] : cards.filter(({ group }) => group === 'working');
  const graph = graphOf(tasks);
  const row = (card: Card) => {
    const held = card.item.kind === 'task' && card.group === 'needsYou' ? heldWords(heldBy(graph, card.item.task.id).length) : '';
    return <Row key={card.key} card={card} now={now} held={held} isOpen={card.item.kind === 'task' && task !== null && [card.item.task.id, ...idsOf(card.item.task)].includes(task)} />;
  };
  return (
    <nav ref={list} aria-label="Your work" className="mt-3 min-h-0 flex-1 overflow-y-auto border-t border-line px-2 pb-4">
      <h2 className="flex h-10 items-center gap-1 px-2 text-small font-medium"><HowMany needs={needs} /></h2>
      <ul data-needs className="space-y-px">{needs.map(row)}</ul>
      {working.length > 0 && <h2 className="mt-2 flex h-10 items-center px-2 text-small font-medium text-soft">{working.length} at work</h2>}
      <ul className="space-y-px">{working.map(row)}</ul>
    </nav>
  );
}

/** Moves the keyboard to the row of a card, or to the line that hides it. */
export function focusRow(key: string) {
  const row = document.querySelector<HTMLElement>(`[data-row="${CSS.escape(key)}"]`);
  (row?.closest('details:not([open])')?.querySelector('summary') ?? row?.querySelector<HTMLElement>('a, button'))?.focus();
}

function Row({ card, now, held, isOpen }: { card: Card; now: number; held: string; isOpen: boolean }) {
  const { item, title, alert, mark, status } = card;
  const Icon = ICON[mark];
  const isQueued = item.kind === 'task' && item.task.queue;
  const contest = item.kind === 'task' && !isQueued && contestIn(item.task);
  return (
    <li data-row={card.key} aria-current={isOpen ? 'true' : undefined} className={`relative flex gap-2 rounded-md px-2 py-1.5 ${isOpen ? 'bg-frame-lift' : 'hover:bg-frame-lift/60'}`}>
      <span className={`flex h-4.5 w-4 shrink-0 items-center ${ALERT_TEXT[alert]}`}>{Icon && <Icon aria-hidden className="size-3.5" />}</span>
      <div className="min-w-0 flex-1">
        <div className="flex gap-2">
          <Opens card={card} label={[title, item.project, status, held, `${ago(item.at, now)} ago`].filter(Boolean).join(', ')} className={`min-w-0 flex-1 text-label ${WHOLE}`}><span className="line-clamp-2 break-words">{title}</span></Opens>
          <Time at={item.at} now={now} />
        </div>
        <p className="truncate text-small text-soft">{item.project}{(saysStatus(card) || isQueued) && <span className={`ml-1.5 ${ALERT_TEXT[alert]}`}>{status}</span>}</p>
        {contest && <p className="truncate text-small text-soft">{attemptsLine(contest)}</p>}
        {held && <p className="truncate text-small text-soft">{held}</p>}
      </div>
    </li>
  );
}

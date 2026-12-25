import { useEffect, useRef, useState } from 'react';
import type { SessionLine, TaskLine } from '../api.ts';
import { type Card, cardsOf } from '../board/cards.ts';
import { Opens, Time, WHOLE } from '../SessionRow.tsx';
import { ago, ALERT_TEXT } from '../words.ts';
import { groupWork } from '../work.ts';

type Props = { tasks: TaskLine[]; sessions: SessionLine[]; open: number };

/** What else needs you, beside the review. It stays while you go from task to task. */
export function Queue({ tasks, sessions, open }: Props) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const list = useRef<HTMLElement>(null);
  const loaded = tasks.length > 0;
  useEffect(() => void list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' }), [open, loaded]);
  const cards = cardsOf(groupWork(tasks, sessions, now));
  const needs = cards.filter(({ group }) => group === 'needsYou');
  const working = cards.filter(({ group }) => group === 'working');
  const rows = (own: Card[]) => <ul>{own.map((card) => <Row key={card.key} card={card} now={now} isOpen={card.key === `task ${open}`} />)}</ul>;
  return (
    <nav ref={list} aria-label="Your work" className="w-66 shrink-0 overflow-y-auto border-r border-line bg-panel pb-6">
      <h2 className="flex h-12 items-center px-4 text-label font-bold">{needs.length ? `${needs.length} ${needs.length === 1 ? 'needs' : 'need'} you` : 'Nothing needs you'}</h2>
      {rows(needs)}
      {working.length > 0 && <h2 className="mt-4 flex h-12 items-center border-t border-line px-4 pt-2 text-label font-bold text-soft">{working.length} at work</h2>}
      {rows(working)}
    </nav>
  );
}

function Row({ card, now, isOpen }: { card: Card; now: number; isOpen: boolean }) {
  const { item, title, alert, status } = card;
  return (
    <li aria-current={isOpen ? 'true' : undefined} className={`relative px-4 py-2.5 ${isOpen ? 'bg-lift before:absolute before:inset-y-0 before:left-0 before:w-[3px] before:bg-text' : 'hover:bg-raised'}`}>
      <p className="flex justify-between gap-2 text-small text-soft"><span className="truncate">{item.project}</span><Time at={item.at} now={now} className="text-dim" /></p>
      <Opens card={card} label={[title, item.project, status, `${ago(item.at, now)} ago`].join(', ')} className={`block w-full text-label ${WHOLE}`}><span className="line-clamp-2 break-words">{title}</span></Opens>
      <p className={`truncate text-small ${alert === 'grey' ? 'text-dim' : ALERT_TEXT[alert]}`}>{status}</p>
    </li>
  );
}

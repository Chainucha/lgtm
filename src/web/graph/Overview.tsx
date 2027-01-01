import { useRef } from 'react';
import { type Card, doingOf, saysStatus, shortOf } from '../board/cards.ts';
import { useHeld } from '../board/useHeld.ts';
import { NowCard } from '../NowCard.tsx';
import { heldWords } from '../Needs.tsx';
import { WorkRow } from '../SessionRow.tsx';
import { firstUp, type Graph, waitingOf } from './links.ts';

type Props = { graph: Graph; cards: Map<number, Card>; now: number; onFind: (id: number) => void };

/** What to do first. The Board can't say which of two amber cards frees more work. */
export function Overview({ graph, cards, now, onFind }: Props) {
  const needs = firstUp(graph).map(({ task, held }) => ({ card: cards.get(task.id)!, held }));
  const waiting = graph.tasks.filter((task) => waitingOf(task, graph.byId)).length;
  const find = ({ item }: Card) => () => item.kind === 'task' && onFind(item.task.id);
  const [first, ...rest] = needs;
  if (!first) {
    return (
      <>
        <h2 className="text-title">Nothing needs you</h2>
        {waiting > 0 && <p className="mt-2 text-soft">{waiting === 1 ? '1 task waits. It starts by itself when the one before it is done.' : `${waiting} tasks wait. They start by themselves when the tasks before them are done.`}</p>}
      </>
    );
  }
  return (
    <>
      <h2 className="text-title">{first.held ? 'Do this first' : 'Needs you'}</h2>
      {!first.held && <p className="mt-1 text-soft">No other task waits for {rest.length ? 'these' : 'this'}.</p>}
      <div className="mt-3 space-y-3">
        <NowCard card={first.card} now={now} held={heldWords(first.held)} onFind={find(first.card)} />
        <ul className="empty:hidden">{rest.map(({ card, held }) => <WorkRow key={card.key} card={card} now={now} rest={heldWords(held)} onFind={find(card)} />)}</ul>
      </div>
    </>
  );
}

/** What goes on beside the tasks in the drawing. What needs you stands in the list at the left. */
export function AlsoAtWork({ title = 'Also at work', graph, cards, now }: { title?: string; graph: Graph; cards: Card[]; now: number }) {
  const hasRow = ({ group, item }: Card) => group === 'working' && !(item.kind === 'task' && graph.byId.has(item.task.id));
  const list = useRef<HTMLDivElement>(null);
  const working = useHeld(cards, hasRow, list).filter(hasRow);
  return (
    <div ref={list}>
      <h2 className="text-title">{title}</h2>
      {working.length
        ? <ul className="mt-2">{working.map((card) => <WorkRow key={card.key} card={card} now={now} rest={doingOf(card) || (saysStatus(card) ? '' : shortOf(card))} />)}</ul>
        : <p className="mt-1 text-soft">Nothing else is at work.</p>}
    </div>
  );
}

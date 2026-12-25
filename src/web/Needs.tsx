import { useMemo, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { isHere, type TaskLine } from './api.ts';
import type { Card } from './board/cards.ts';
import { graphOf, heldBy } from './graph/links.ts';
import { byProject, firstOf } from './home.ts';
import { NowCard } from './NowCard.tsx';
import { WorkRow } from './SessionRow.tsx';

/** So many rows leave what stands below them in sight. */
const ROWS = 4;
/** A longer list than this stands under its projects. */
const PLAIN = 8;

export function HowMany({ needs }: { needs: Card[] }) {
  if (!needs.length) return 'Nothing needs you';
  return <><span className={needs.some(({ alert }) => alert === 'red') ? 'text-red' : 'text-amber'}>{needs.length}</span> {needs.length === 1 ? 'needs' : 'need'} you</>;
}

export const heldWords = (held: number) => (!held ? '' : held === 1 ? '1 task waits for this' : `${held} tasks wait for this`);

/** On a canvas, `onFind` shows where the card is. `loud` is false while another button is the next step. */
type Props = { needs: Card[]; tasks: TaskLine[]; now: number; loud?: boolean; onFind?: (key: string) => void };

/** What needs you: the first one large, and the others as rows. The same on Home and beside the board. */
export function Needs({ needs, tasks, now, loud = true, onFind }: Props) {
  const [all, setAll] = useState(false);
  const graph = useMemo(() => graphOf(tasks), [tasks]);
  const held = ({ item }: Card) => (item.kind === 'task' ? heldWords(heldBy(graph, item.task.id).length) : '');
  const row = (card: Card) => <WorkRow key={card.key} card={card} now={now} rest={held(card)} onFind={onFind} />;
  const first = firstOf(needs, isHere());
  const rows = needs.filter((card) => card !== first);
  const more = all ? 0 : rows.length - ROWS;
  return (
    <div className="space-y-3">
      {first && <NowCard key={first.key} card={first} now={now} held={held(first)} loud={loud} onFind={onFind} />}
      {all && rows.length > PLAIN
        ? byProject(rows).map(([project, own]) => (
          <section key={project} className="pt-4">
            <h2 className="text-label font-bold">{project}</h2>
            <ul>{own.map(row)}</ul>
          </section>
        ))
        : <ul className="empty:hidden">{(more > 0 ? rows.slice(0, ROWS) : rows).map(row)}</ul>}
      {more > 0 && <Button variant="ghost" className="-mt-3 -ml-4 h-11 text-soft" onClick={() => setAll(true)}>Show {more} more</Button>}
    </div>
  );
}

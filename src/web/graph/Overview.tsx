import { LocateFixed } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Actions } from '../board/Actions.tsx';
import type { Card } from '../board/cards.ts';
import { Count } from '../shell/Count.tsx';
import { StatusMark } from '../shell/StatusMark.tsx';
import { count } from '../words.ts';
import { firstUp, type Graph, waitingOf } from './links.ts';

type Props = { graph: Graph; cards: Map<number, Card>; chats: number; onFind: (id: number) => void; short?: boolean };

const waitText = (held: number) => (held === 1 ? '1 task waits for it.' : `${held} tasks wait for it.`);

/** What to do first. The Board can't say which of two amber cards frees more work. */
export function Overview({ graph, cards, chats, onFind, short = false }: Props) {
  const needs = firstUp(graph);
  const [first, ...others] = needs;
  const frees = !!first?.held;
  const waiting = graph.tasks.filter((task) => waitingOf(task, graph.byId)).length;
  const rows = frees ? others : needs;
  const alert = needs.some(({ task }) => task.alert === 'red') ? 'red' : 'amber';
  return (
    <div className="space-y-5 max-lg:sm:columns-2 max-lg:sm:gap-8">
      {frees && (
        <section className="break-inside-avoid">
          <h2 className="text-[20px] leading-[26px] font-bold">Do this first</h2>
          <div className="mt-3 rounded-lg bg-raised p-3 shadow-card">
            <Status card={cards.get(first.task.id)} />
            <h3 className="mt-1 line-clamp-2 leading-[21px] font-medium break-words">{first.task.title}</h3>
            <p className="mt-1 text-soft">{waitText(first.held)}</p>
            <p className="text-[13px] text-dim">{first.task.project}, task {first.task.id}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {cards.get(first.task.id) && <Actions card={cards.get(first.task.id)!} both={false} />}
              <Find task={first.task} onFind={onFind} />
            </div>
          </div>
        </section>
      )}
      {!first && (
        <section>
          <h2 className="text-[20px] leading-[26px] font-bold">Nothing needs you</h2>
          <p className="mt-2 text-soft">{!waiting ? 'No task waits for another.' : waiting === 1 ? '1 task waits. It starts by itself when the one before it is done.' : `${waiting} tasks wait. They start by themselves when the tasks before them are done.`}</p>
        </section>
      )}
      {rows.length > 0 && !(short && frees) && (
        <section className="break-inside-avoid">
          {frees ? <h2 className="text-[13px] text-dim">Also needs you</h2> : <h2 className="flex items-center gap-2 text-[20px] leading-[26px] font-bold">Needs you<Count n={rows.length} alert={alert} /></h2>}
          {!frees && graph.links.length > 0 && <p className="mt-2 text-soft">No other task waits for these.</p>}
          <ul className="mt-2 space-y-2">
            {rows.map(({ task, held }) => (
              <li key={task.id} className="flex items-center gap-2 rounded-lg bg-raised p-3 shadow-card">
                <div className="min-w-0 flex-1">
                  <Status card={cards.get(task.id)} />
                  <a href={`#/task/${task.id}`} className="block truncate rounded-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-ring">{task.title}</a>
                  {held > 0 && <p className="text-[13px] text-dim">{waitText(held)}</p>}
                </div>
                <Find task={task} onFind={onFind} />
              </li>
            ))}
          </ul>
        </section>
      )}
      {chats > 0 && <p className="text-soft">{count(chats, 'chat')} also {chats === 1 ? 'needs' : 'need'} you, on the <a href="#/" className="text-primary underline underline-offset-4">Board</a>.</p>}
    </div>
  );
}

const Status = ({ card }: { card: Card | undefined }) => card && <StatusMark mark={card.mark} alert={card.alert} text={card.status} />;
const Find = ({ task, onFind }: { task: { id: number; title: string }; onFind: (id: number) => void }) => (
  <Button variant="outline" size="sm" className="h-9" aria-label={`Find ${task.title}`} onClick={() => onFind(task.id)}><LocateFixed aria-hidden />Find</Button>
);

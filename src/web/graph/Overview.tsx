import { Actions } from '../board/Actions.tsx';
import type { Card } from '../board/cards.ts';
import { Count } from '../shell/Count.tsx';
import { StatusMark } from '../shell/StatusMark.tsx';
import { firstUp, type Graph, waitingOf } from './links.ts';

type Props = { graph: Graph; cards: Map<number, Card>; onFind: (id: number) => void; short: boolean };

const waitText = (held: number) => (held === 1 ? '1 task waits for it.' : `${held} tasks wait for it.`);

/** What to do first. The Board can't say which of two amber cards frees more work. */
export function Overview({ graph, cards, onFind, short }: Props) {
  const needs = firstUp(graph);
  const [first, ...others] = needs;
  const frees = !!first?.held;
  const waiting = graph.tasks.filter((task) => waitingOf(task, graph.byId)).length;
  const rows = frees ? others : needs;
  const alert = needs.some(({ task }) => task.alert === 'red') ? 'red' : 'amber';
  const status = (id: number) => {
    const card = cards.get(id);
    return card && <StatusMark mark={card.mark} alert={card.alert} text={card.status} />;
  };
  return (
    <div className="space-y-5 max-lg:sm:columns-2 max-lg:sm:gap-8">
      {frees && (
        <section className="break-inside-avoid">
          <h2 className="text-[20px] leading-[26px] font-bold">Do this first</h2>
          <div className="relative mt-3 rounded-lg bg-raised p-3 hover:bg-lift">
            {status(first.task.id)}
            <h3 className="mt-1 leading-[21px] font-medium"><FindButton task={first.task} onFind={onFind} cut="line-clamp-2" /></h3>
            <p className="mt-1 text-soft">{waitText(first.held)}</p>
            <p className="text-[13px] text-dim">{first.task.project}, task {first.task.id}</p>
            {cards.get(first.task.id) && <div className="relative z-10 mt-3 w-fit"><Actions card={cards.get(first.task.id)!} both={false} /></div>}
          </div>
        </section>
      )}
      {!first && (
        <section>
          <h2 className="text-[20px] leading-[26px] font-bold">Nothing needs you</h2>
          {waiting > 0 && <p className="mt-2 text-soft">{waiting === 1 ? '1 task waits. It starts by itself when the one before it is done.' : `${waiting} tasks wait. They start by themselves when the tasks before them are done.`}</p>}
        </section>
      )}
      {rows.length > 0 && !(short && frees) && (
        <section className="break-inside-avoid">
          {frees ? <h2 className="text-[13px] text-dim">Also needs you</h2> : <h2 className="flex items-center gap-2 text-[20px] leading-[26px] font-bold">Needs you<Count n={rows.length} alert={alert} /></h2>}
          {!frees && <p className="mt-2 text-soft">No other task waits for these.</p>}
          <ul className="-mx-3 mt-1">
            {rows.map(({ task, held }) => (
              <li key={task.id} className="relative rounded-md px-3 py-2 hover:bg-raised">
                {status(task.id)}
                <FindButton task={task} onFind={onFind} cut="block truncate" />
                {held > 0 && <p className="text-[13px] text-dim">{waitText(held)}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/** As big as its row. It chooses the task and brings it into view. */
const FindButton = ({ task, onFind, cut }: { task: { id: number; title: string }; onFind: (id: number) => void; cut: string }) => (
  <button type="button" onClick={() => onFind(task.id)} className="block w-full cursor-pointer text-left font-medium outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:outline-2 focus-visible:after:outline-ring">
    <span className={`break-words ${cut}`}>{task.title}</span>
  </button>
);

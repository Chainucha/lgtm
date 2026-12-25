import type { Card } from '../board/cards.ts';
import { StatusMark } from '../shell/StatusMark.tsx';
import { ChosenTask } from './ChosenTask.tsx';
import type { GraphLayout } from './layout.ts';
import { type Graph, heldBy } from './links.ts';

type Props = { graph: Graph; layout: GraphLayout; cards: Map<number, Card>; chosen: number | null; onChoose: (id: number | null) => void };

/** The same links as a list. It is the only form on a phone, and the way around if a drawing does not work for you. */
export function TextForm({ graph, layout, cards, chosen, onChoose }: Props) {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-8 px-4 py-6">
      {layout.lanes.map(({ name, tasks }) => {
        const inOrder = [...tasks].sort((a, b) => Number(layout.cards.get(a.id)?.single ?? true) - Number(layout.cards.get(b.id)?.single ?? true) || (layout.cards.get(a.id)?.column ?? 0) - (layout.cards.get(b.id)?.column ?? 0) || a.id - b.id);
        return (
          <section key={name}>
            <h2 className="text-[17px] leading-[23px] font-bold">{name}</h2>
            <ol className="mt-2 space-y-2">
              {inOrder.map((task) => {
                const place = layout.cards.get(task.id);
                const card = cards.get(task.id);
                const held = heldBy(graph, task.id).length;
                const open = chosen === task.id;
                return (
                  <li key={task.id} className={place && !place.single ? ['', 'sm:ml-6', 'sm:ml-12'][Math.min(place.column, 2)] : ''}>
                    <button type="button" aria-expanded={open} onClick={() => onChoose(open ? null : task.id)} className="block w-full cursor-pointer rounded-lg border border-faint bg-raised px-4 py-3 text-left shadow-card hover:bg-lift focus-visible:outline-2 focus-visible:outline-ring aria-expanded:rounded-b-none aria-expanded:border-ring">
                      <span className="flex items-baseline justify-between gap-3"><span className="font-medium break-words">{task.title}</span><span className="shrink-0 text-[13px] text-dim">task {task.id}</span></span>
                      {card && <StatusMark mark={card.mark} alert={card.alert} text={card.status} />}
                      {held > 0 && <span className="block text-[13px] text-dim">{held === 1 ? '1 task waits for this' : `${held} tasks wait for this`}</span>}
                    </button>
                    {open && <div className="rounded-b-lg border border-t-0 border-ring bg-panel p-4"><ChosenTask task={task} graph={graph} cards={cards} onChoose={onChoose} inList /></div>}
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}

import { X } from 'lucide-react';
import type { Ref } from 'react';
import type { TaskLine } from '../api.ts';
import { Actions } from '../board/Actions.tsx';
import type { Card } from '../board/cards.ts';
import { IconButton } from '../shell/IconButton.tsx';
import { StatusMark } from '../shell/StatusMark.tsx';
import { partsAddress } from '../parts/PartsRow.tsx';
import { contestIn } from '../work.ts';
import { type Graph, type Kind, reach } from './links.ts';
import { StopWaiting } from './StopWaiting.tsx';

const KIND: Record<Kind, string> = { ready: 'Ready', open: 'Not ready yet', never: 'Abandoned, will never be ready' };

type Props = { task: TaskLine; graph: Graph; cards: Map<number, Card>; onChoose: (id: number | null) => void; heading: Ref<HTMLHeadingElement> };

/** Everything about one task that has to do with order: what it waits for, and what waits for it. */
export function ChosenTask({ task, graph, cards, onChoose, heading }: Props) {
  const card = cards.get(task.id);
  const before = graph.links.filter(({ to }) => to === task.id);
  const after = graph.links.filter(({ from }) => from === task.id);
  const further = (way: 'before' | 'after', direct: number) => reach(graph.links, task.id, way).size - direct;
  const unknown = task.after.filter((id) => !graph.byId.has(id));
  return (
    <div className="card-in space-y-6">
      <section>
        <div className="flex items-start justify-between gap-2">
          <h2 ref={heading} tabIndex={-1} className="text-title break-words outline-none">{task.title}</h2>
          <IconButton name="Close" className="-mt-0.5 -mr-2" onClick={() => onChoose(null)}><X aria-hidden /></IconButton>
        </div>
        {card && <div className="mt-1"><StatusMark mark={card.mark} alert={card.alert} text={card.status} /></div>}
        <p className="mt-1 text-small text-soft">{task.project}, task {task.id}, {task.team}</p>
        {/* The reason why it waits stands below, with its task. */}
        {card && !card.why && card.about !== card.status && <p className="mt-2 break-words text-soft">{card.about}</p>}
        {card && <div className="mt-3 flex flex-wrap items-center gap-2"><Actions card={card} /></div>}
        {!contestIn(task) && <p className="mt-3"><a href={partsAddress(task.id)} className="rounded-md text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">Show its parts</a></p>}
      </section>
      <Linked title="Waits for" more={further('before', before.length)} moreText="before that">
        {before.map(({ from, kind }) => (
          <li key={from}>
            <TaskButton task={graph.byId.get(from)!} note={KIND[kind]} why={task.afterWhy?.[from]} onChoose={onChoose} />
            {kind === 'never' && <div className="px-2 pb-2"><StopWaiting task={task.id} other={from} /></div>}
          </li>
        ))}
        {unknown.map((id) => <li key={id} className="px-2 py-1"><a href={`#/task/${id}`} className="text-primary underline underline-offset-4">Task {id}</a></li>)}
      </Linked>
      <Linked title="Waiting for this" more={further('after', after.length)} moreText="after that">
        {after.map(({ to }) => <li key={to}><TaskButton task={graph.byId.get(to)!} note={cards.get(to)?.status ?? ''} onChoose={onChoose} /></li>)}
      </Linked>
    </div>
  );
}

type LinkedProps = { title: string; more: number; moreText: string; children: [React.ReactNode[], React.ReactNode[]] | React.ReactNode[] };
function Linked({ title, more, moreText, children }: LinkedProps) {
  if (!children.flat().length) return null;
  return (
    <section>
      <h3 className="text-small text-soft">{title}</h3>
      <ul className="-mx-2 mt-1">{children}</ul>
      {more > 0 && <p className="text-small text-soft">and {more} more {moreText}</p>}
    </section>
  );
}

const TaskButton = ({ task, note, why, onChoose }: { task: TaskLine; note: string; why?: string | undefined; onChoose: (id: number) => void }) => (
  <button type="button" onClick={() => onChoose(task.id)} className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-left hover:bg-raised focus-visible:outline-2 focus-visible:outline-ring">
    <span className="block break-words">{task.title}</span>
    <span className="block text-small text-soft">Task {task.id}. {note}</span>
    {why && <span className="block text-small break-words">Why: {why}</span>}
  </button>
);

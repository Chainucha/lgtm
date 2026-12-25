import { X } from 'lucide-react';
import { type Ref, useState } from 'react';
import { messageOf, send, type TaskLine } from '../api.ts';
import { Actions } from '../board/Actions.tsx';
import type { Card } from '../board/cards.ts';
import { ActButton } from '../components/ActButton.tsx';
import { IconButton } from '../shell/IconButton.tsx';
import { StatusMark } from '../shell/StatusMark.tsx';
import { useToast } from '../shell/Toasts.tsx';
import { whoIs } from '../words.ts';
import { type Graph, type Kind, reach } from './links.ts';

const KIND: Record<Kind, string> = { ready: 'Ready', open: 'Not ready yet', never: 'Abandoned, will never be ready' };

type Props = { task: TaskLine; graph: Graph; cards: Map<number, Card>; onChoose: (id: number | null) => void; heading?: Ref<HTMLHeadingElement>; inList?: boolean };

/** Everything about one task that has to do with order: what it waits for, what waits for it, and its steps. */
export function ChosenTask({ task, graph, cards, onChoose, heading, inList = false }: Props) {
  const card = cards.get(task.id);
  const before = graph.links.filter(({ to }) => to === task.id);
  const after = graph.links.filter(({ from }) => from === task.id);
  const further = (way: 'before' | 'after', direct: number) => reach(graph.links, task.id, way).size - direct;
  const unknown = task.after.filter((id) => !graph.byId.has(id));
  return (
    <div className="card-in space-y-5 max-lg:sm:columns-2 max-lg:sm:gap-8">
      <section className="break-inside-avoid">
        {!inList && (
          <div className="flex items-start justify-between gap-2">
            <h2 ref={heading} tabIndex={-1} className="text-[20px] leading-[26px] font-bold break-words outline-none">{task.title}</h2>
            <IconButton name="Close" onClick={() => onChoose(null)}><X aria-hidden /></IconButton>
          </div>
        )}
        {!inList && card && <div className="mt-1"><StatusMark mark={card.mark} alert={card.alert} text={card.status} /></div>}
        <p className="mt-1 text-[13px] text-dim">{task.project}, task {task.id}, {task.team}</p>
        <p className="mt-2 break-words text-soft">{task.now}</p>
        {card && <div className="mt-3 flex flex-wrap items-center gap-2"><Actions card={card} /></div>}
      </section>
      <Linked title="Waits for" none="Waits for nothing." more={further('before', before.length)} moreText="before that">
        {before.map(({ from, kind }) => (
          <li key={from}>
            <TaskButton task={graph.byId.get(from)!} note={KIND[kind]} onChoose={onChoose} />
            {kind === 'never' && <StopWaiting task={task} other={from} />}
          </li>
        ))}
        {unknown.map((id) => <li key={id} className="px-2 py-1"><a href={`#/task/${id}`} className="text-primary underline underline-offset-4">Task {id}</a></li>)}
      </Linked>
      <Linked title="Waiting for this" none="Nothing waits for this." more={further('after', after.length)} moreText="after that">
        {after.map(({ to }) => <li key={to}><TaskButton task={graph.byId.get(to)!} note={cards.get(to)?.status ?? ''} onChoose={onChoose} /></li>)}
      </Linked>
      <section className="break-inside-avoid">
        <h3 className="text-[13px] text-dim">Steps</h3>
        <ol className="mt-1">
          {task.steps.map(({ name, who, state }, i) => (
            <li key={i} className={`border-l-2 py-1 pl-3 ${state === 'next' ? 'border-dashed border-input' : 'border-solid border-dim'} ${state === 'now' ? 'font-medium' : 'text-soft'}`}>
              {name} <span className="text-[13px] text-dim">{whoIs(who)}{state === 'past' ? ', done' : state === 'now' ? ', now' : ''}</span>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

type LinkedProps = { title: string; none: string; more: number; moreText: string; children: [React.ReactNode[], React.ReactNode[]] | React.ReactNode[] };
function Linked({ title, none, more, moreText, children }: LinkedProps) {
  const empty = !children.flat().length;
  return (
    <section className="break-inside-avoid">
      <h3 className="text-[13px] text-dim">{title}</h3>
      {empty ? <p className="mt-1 text-soft">{none}</p> : <ul className="-mx-2 mt-1">{children}</ul>}
      {more > 0 && <p className="text-[13px] text-dim">and {more} more {moreText}</p>}
    </section>
  );
}

const TaskButton = ({ task, note, onChoose }: { task: TaskLine; note: string; onChoose: (id: number) => void }) => (
  <button type="button" onClick={() => onChoose(task.id)} className="block w-full cursor-pointer rounded-md px-2 py-1.5 text-left hover:bg-raised focus-visible:outline-2 focus-visible:outline-ring">
    <span className="block break-words">{task.title}</span>
    <span className="block text-[13px] text-dim">Task {task.id}. {note}</span>
  </button>
);

/** The only change the page makes to links. You have to decide here anyway, because the task never starts by itself. */
function StopWaiting({ task, other }: { task: TaskLine; other: number }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const toast = useToast();
  const stop = async () => {
    setBusy(true);
    setProblem('');
    try {
      await send('DELETE', `/api/tasks/${task.id}/after/${other}`);
      toast(`Task ${task.id} no longer waits for task ${other}.`);
    } catch (error) {
      setProblem(messageOf(error));
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2 px-2 pb-2">
      <ActButton variant="outline" size="sm" busy={busy} onClick={stop}>Stop waiting for task {other}</ActButton>
      {problem && <p role="alert" className="text-[13px] text-red">{problem}</p>}
    </div>
  );
}

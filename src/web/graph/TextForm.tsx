import type { Card } from '../board/cards.ts';
import { BLOCK, Blocks } from '../shell/Blocks.tsx';
import { StatusMark } from '../shell/StatusMark.tsx';
import { type Graph, type InOrder, treesOf } from './links.ts';

type Props = { graph: Graph; cards: Map<number, Card>; chosen: number | null; onChoose: (id: number | null) => void };

const FRAME = { red: 'border-2 border-red', amber: 'border-2 border-amber', grey: 'border-input' };

/** The same links in the page itself, for when a canvas does not work for you. */
export function TextForm({ graph, cards, chosen, onChoose }: Props) {
  const draw = ({ task, also }: InOrder) => {
    const card = cards.get(task.id)!;
    const open = chosen === task.id;
    return (
      <button type="button" data-task={task.id} aria-pressed={open} onClick={() => onChoose(open ? null : task.id)} className={`${BLOCK} ${FRAME[card.alert]} block w-full cursor-pointer px-4 py-3 text-left hover:bg-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring aria-pressed:bg-lift`}>
        <StatusMark mark={card.mark} alert={card.alert} text={card.status} />
        <span className="mt-1 block font-medium break-words">{task.title}</span>
        <span className="block text-small text-soft">{task.project}, task {task.id}{also.length > 0 && `, also after task ${also.join(', ')}`}</span>
      </button>
    );
  };
  return <div className="mx-auto w-full max-w-3xl space-y-10 px-4 py-6">{treesOf(graph).map((tree) => <Blocks key={tree.key} tree={tree} draw={draw} />)}</div>;
}

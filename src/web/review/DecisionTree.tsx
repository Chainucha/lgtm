import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { BLOCK, Blocks } from '../shell/Blocks.tsx';
import { splitDecision } from '../words.ts';
import { type Decided, drawingOf } from './decided.ts';

/** Without a `title` the task has no block, because its name stands above already. */
type Props = { title?: string | undefined; tops: Decided[]; draw: (branch: Decided) => ReactNode };

/** What you decided, with arrows to what follows from it. With a title the task is the block above all of it. */
export function DecisionTree({ title, tops, draw }: Props) {
  const tree = drawingOf(tops);
  const block = (branch: Decided | null) => (branch ? draw(branch) : <p className={`${BLOCK} border-input px-3 py-2 text-center font-medium`}><span className="line-clamp-2 break-words">{title}</span></p>);
  if (title !== undefined) return <Blocks tree={tree} draw={block} />;
  // Below a tree the next one needs more room, or it would look like a part of it.
  return <div className={tops.some(({ answers }) => answers.length) ? 'space-y-5' : 'space-y-2'}>{tree.children.map((top) => <Blocks key={top.key} tree={top} draw={block} />)}</div>;
}

type WordsProps = { branch: Decided; numbered: boolean; looked?: boolean; whole?: boolean; children?: ReactNode };

/** The number, the title and what stands under it. Without a tree there is no number. */
export function DecisionWords({ branch, numbered, looked = false, whole = false, children }: WordsProps) {
  const { title, details } = splitDecision(branch.item.decision.text);
  const from = branch.parent?.number;
  return (
    <>
      {numbered && <span aria-hidden className="shrink-0 text-small text-soft tabular-nums">{branch.number}</span>}
      <span className="min-w-0 flex-1">
        <span className="sr-only">{looked && 'Looked at. '}{numbered && `Decision ${branch.number}. `}{from && `Follows from decision ${from}. `}</span>
        <span className={`break-words ${whole ? 'block' : 'line-clamp-3'} ${looked ? 'text-soft' : ''}`}>{title}</span>
        {whole && details && <span className="mt-0.5 block text-small whitespace-pre-line text-soft">{details}</span>}
        {children}
      </span>
      {looked && <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-soft" />}
    </>
  );
}

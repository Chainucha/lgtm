import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import { BLOCK, Blocks } from '../shell/Blocks.tsx';
import { splitDecision } from '../words.ts';
import { type Decided, drawingOf } from './decided.ts';

type Props = { title: string; tops: Decided[]; draw: (branch: Decided) => ReactNode; isShut?: (branch: Decided) => boolean };

/** The task as the top block, with arrows to what you decided and on to what follows from that. */
export const DecisionTree = ({ title, tops, draw, isShut }: Props) => (
  <Blocks
    tree={drawingOf(tops, isShut)}
    draw={(branch) => (branch ? draw(branch) : <p className={`${BLOCK} border-input px-3 py-2 text-center leading-[21px] font-medium`}><span className="line-clamp-2 break-words">{title}</span></p>)}
  />
);

type WordsProps = { branch: Decided; numbered: boolean; looked?: boolean; whole?: boolean; children?: ReactNode };

/** The number, the title and what stands under it. Without a tree there is no number. */
export function DecisionWords({ branch, numbered, looked = false, whole = false, children }: WordsProps) {
  const { title, details } = splitDecision(branch.item.decision.text);
  const from = branch.parent?.number;
  return (
    <>
      {numbered && <span aria-hidden className="shrink-0 text-[13px] leading-[21px] font-normal text-dim tabular-nums">{branch.number}</span>}
      <span className="min-w-0 flex-1">
        <span className="sr-only">{looked && 'Looked at. '}{numbered && `Decision ${branch.number}. `}{from && `Follows from decision ${from}. `}</span>
        <span className={`leading-[21px] break-words ${whole ? 'block' : 'line-clamp-3'} ${looked ? 'text-soft' : ''}`}>{title}</span>
        {whole && details && <span className="mt-0.5 block text-[13px] leading-[18px] whitespace-pre-line text-soft">{details}</span>}
        {children}
      </span>
      {looked && <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-soft" />}
    </>
  );
}

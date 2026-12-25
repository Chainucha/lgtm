import { Check, ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { splitDecision } from '../words.ts';
import { type Decided, idOf, sizeOf } from './decided.ts';

/** From here on no more indent, because the text needs the room. The row says what it follows from instead. */
const DEEPEST = 3;

type Props = {
  branches: Decided[];
  row: (branch: Decided, depth: number) => ReactNode;
  /** The answers of this one stay behind a button until you open them. */
  fold?: (branch: Decided) => { open: boolean; toggle: () => void } | null;
  depth?: number;
};

/** Each decision with the ones that follow from it below. */
export function DecisionList({ branches, row, fold = () => null, depth = 1 }: Props) {
  return (
    <ul className={`space-y-1 ${depth > 1 ? 'mt-1' : ''} ${depth > 1 && depth <= DEEPEST ? 'ml-3 border-l border-input pl-3 max-sm:ml-1 max-sm:pl-2' : ''}`}>
      {branches.map((branch) => {
        const { answers } = branch;
        const folded = fold(branch);
        return (
          <li key={branch.number}>
            {row(branch, depth)}
            {folded && (
              <button
                type="button"
                data-fold={idOf(branch)}
                aria-expanded={folded.open}
                onClick={folded.toggle}
                className="mt-1 ml-3 flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md px-2 text-[13px] text-soft hover:bg-panel focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
              >
                <ChevronDown aria-hidden className={`size-4 ${folded.open ? '' : '-rotate-90'}`} />
                {sizeOf(branch)} more, all proven
              </button>
            )}
            {answers.length > 0 && (!folded || folded.open) && <DecisionList branches={answers} row={row} fold={fold} depth={depth + 1} />}
          </li>
        );
      })}
    </ul>
  );
}

type WordsProps = { branch: Decided; depth: number; numbered: boolean; looked?: boolean; whole?: boolean; children?: ReactNode };

/** The number, the title and what stands under it. Without a tree there is no number. */
export function DecisionWords({ branch, depth, numbered, looked = false, whole = false, children }: WordsProps) {
  const { title, details } = splitDecision(branch.item.decision.text);
  const done = <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-soft" />;
  const from = branch.parent?.number;
  return (
    <>
      {numbered && <span aria-hidden className="w-5 shrink-0 text-[13px] leading-[21px] font-normal text-dim tabular-nums">{looked ? done : branch.number}</span>}
      <span className="min-w-0 flex-1">
        <span className="sr-only">{looked && 'Looked at. '}{numbered && `Decision ${branch.number}. `}{from && `Follows from decision ${from}. `}</span>
        <span className={`break-words ${whole ? 'block' : 'line-clamp-2'} ${looked ? 'text-soft' : ''}`}>{title}</span>
        {depth > DEEPEST && <span aria-hidden className="block text-[13px] leading-[18px] font-normal text-dim">follows from {from}</span>}
        {whole && details && <span className="block whitespace-pre-line text-soft">{details}</span>}
        {children}
      </span>
      {!numbered && !whole && <span className={looked ? '' : 'invisible'}>{done}</span>}
    </>
  );
}

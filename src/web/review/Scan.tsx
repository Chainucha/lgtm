import { type KeyboardEvent, useRef, useState } from 'react';
import { byNeed, isProven, provenLine } from '../words.ts';
import { Article, isCalm, type LayoutProps, LookedButton } from './Article.tsx';
import { type Decided, idOf, isUnder, readDecisions } from './decided.ts';
import { DecisionList, DecisionWords } from './DecisionList.tsx';
import { VerdictText } from './Verdict.tsx';

/** One decision at a time. You look at its proof, then come back to the list for the next one. */
export function Scan({ toggle, seen, see, ...parts }: LayoutProps) {
  const { review } = parts;
  const { tops, all, isTree, folds } = readDecisions(review.decisions);
  const [chosen, setChosen] = useState<string | null>(null);
  // What you did with a fold yourself. Until then it is open while it holds the decision you look at.
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const branchOf = (id: string) => all.find((one) => idOf(one) === id);
  const queue = byNeed(review.decisions).map(({ decision }) => branchOf(decision.id)!);
  const isSeen = (one: Decided) => seen.includes(idOf(one));
  const current = (chosen && branchOf(chosen)) || (queue.find((one) => !isSeen(one)) ?? queue[0]!);
  const next = queue.find((one) => one !== current && !isSeen(one));
  const isOpen = (top: Decided) => folded[idOf(top)] ?? isUnder(current, top);
  const setFold = (top: Decided, open: boolean) => setFolded((last) => ({ ...last, [idOf(top)]: open }));

  /** Everything that hides this one opens. */
  const uncover = (one: Decided) => folds.filter((top) => isUnder(one, top)).forEach((top) => setFold(top, true));
  const choose = (to: Decided) => {
    setChosen(idOf(to));
    uncover(to);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: window.innerWidth < 1024 ? 'start' : 'nearest' });
    });
  };
  const focusRow = (one: Decided | null | undefined) => {
    if (!one) return;
    uncover(one);
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-decision="${idOf(one)}"]`)?.focus());
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const { decision, fold } = (event.target as HTMLElement).dataset;
    const at = branchOf(decision ?? fold ?? '');
    const buttons = [...event.currentTarget.querySelectorAll('button')];
    const near = (by: number) => buttons[buttons.indexOf(event.target as HTMLButtonElement) + by]?.focus();
    if (event.key === 'ArrowDown') near(1);
    else if (event.key === 'ArrowUp') near(-1);
    else if (event.key === 'ArrowLeft' && isTree) focusRow(fold ? at : at?.parent);
    else if (event.key === 'ArrowRight' && isTree) focusRow(at?.answers[0]);
    else return;
    event.preventDefault();
  };
  const article = (
    <Article
      {...parts}
      branch={current}
      onParent={choose}
      headingRef={heading}
      besideList={all.length > 1}
      looked={
        <LookedButton
          onClick={() => {
            see(idOf(current));
            if (next) choose(next);
          }}
        >
          {next ? 'Looked at it, next one' : isSeen(current) ? 'Looked at everything' : 'Looked at it'}
        </LookedButton>
      }
    />
  );
  // A list with one row would only repeat the title beside it.
  if (all.length === 1) return article;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(260px,360px)_1fr]">
      <nav aria-label="Your decisions" className="lg:sticky lg:top-6 lg:max-h-[calc(100dvh-12rem)] lg:self-start lg:overflow-y-auto">
        <div className="flex items-center justify-between gap-4"><h2 className="text-[15px] leading-[21px] font-bold">What you decided</h2>{toggle}</div>
        <p className="mb-2 text-[13px] leading-[18px] text-soft">{provenLine(review.decisions)}</p>
        <div ref={list} onKeyDown={onKeyDown}>
          <DecisionList
            branches={tops}
            fold={(one) => (folds.includes(one) ? { open: isOpen(one), toggle: () => setFold(one, !isOpen(one)) } : null)}
            row={(one, depth) => (
              <button
                type="button"
                data-decision={idOf(one)}
                aria-current={one === current}
                onClick={() => choose(one)}
                className="flex w-full cursor-pointer gap-1 rounded-md border-l-2 border-transparent px-3 py-2 text-left hover:bg-panel focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current=true]:border-text aria-[current=true]:bg-panel aria-[current=true]:font-medium"
              >
                <DecisionWords branch={one} depth={depth} numbered={isTree} looked={isSeen(one)}>
                  {!isProven(one.item) && <span className="block text-[13px] leading-[18px] font-normal"><VerdictText {...one.item} calm={isCalm(review)} /></span>}
                </DecisionWords>
              </button>
            )}
          />
        </div>
      </nav>
      {article}
    </div>
  );
}

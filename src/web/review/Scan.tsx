import { ChevronDown } from 'lucide-react';
import { type KeyboardEvent, useRef, useState } from 'react';
import { BLOCK } from '../shell/Blocks.tsx';
import { byNeed, provenLine } from '../words.ts';
import { Article, isCalm, type LayoutProps, LookedButton } from './Article.tsx';
import { type Decided, idOf, isUnder, readDecisions, sizeOf } from './decided.ts';
import { DecisionTree, DecisionWords } from './DecisionTree.tsx';
import { VerdictText } from './Verdict.tsx';

const PRESS = 'w-full cursor-pointer text-left hover:bg-lift focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring';

/** One decision at a time. You choose it in the drawing, and look at its proof below. */
export function Scan({ toggle, seen, see, ...parts }: LayoutProps) {
  const { review } = parts;
  const { tops, all, isTree, folds } = readDecisions(review.decisions);
  const [chosen, setChosen] = useState<string | null>(null);
  // What you did with a fold yourself. Until then it is open while it holds the decision you look at.
  const [folded, setFolded] = useState<Record<string, boolean>>({});
  const heading = useRef<HTMLHeadingElement>(null);
  const drawing = useRef<HTMLDivElement>(null);
  const branchOf = (id: string) => all.find((one) => idOf(one) === id);
  const queue = byNeed(review.decisions).map(({ decision }) => branchOf(decision.id)!);
  const isSeen = (one: Decided) => seen.includes(idOf(one));
  const current = (chosen && branchOf(chosen)) || (queue.find((one) => !isSeen(one)) ?? queue[0]!);
  const next = queue.find((one) => one !== current && !isSeen(one));
  const isShut = (one: Decided) => folds.includes(one) && !(folded[idOf(one)] ?? isUnder(current, one));
  const setFold = (top: Decided, open: boolean) => setFolded((last) => ({ ...last, [idOf(top)]: open }));

  /** Everything that hides this one opens. */
  const uncover = (one: Decided) => folds.filter((top) => isUnder(one, top)).forEach((top) => setFold(top, true));
  const choose = (to: Decided) => {
    setChosen(idOf(to));
    uncover(to);
    requestAnimationFrame(() => {
      const top = heading.current?.getBoundingClientRect().top ?? 0;
      heading.current?.focus({ preventScroll: true });
      // The drawing stands above it. While the heading shows in the upper half, there is enough room for its proof.
      if (top < 0 || top > window.innerHeight / 2) heading.current?.scrollIntoView({ block: 'start' });
    });
  };
  const focusBlock = (one: Decided | null | undefined) => {
    if (!one) return;
    uncover(one);
    requestAnimationFrame(() => drawing.current?.querySelector<HTMLElement>(`[data-decision="${idOf(one)}"]`)?.focus());
  };
  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const { decision, fold } = (event.target as HTMLElement).dataset;
    const at = branchOf(decision ?? fold ?? '');
    const buttons = [...event.currentTarget.querySelectorAll('button')];
    const near = (by: number) => buttons[buttons.indexOf(event.target as HTMLButtonElement) + by]?.focus();
    if (event.key === 'ArrowDown') near(1);
    else if (event.key === 'ArrowUp') near(-1);
    else if (event.key === 'ArrowLeft') isTree ? focusBlock(fold ? at : at?.parent) : near(-1);
    else if (event.key === 'ArrowRight') isTree ? focusBlock(at?.answers[0]) : near(1);
    else return;
    event.preventDefault();
  };
  const article = (
    <Article
      {...parts}
      branch={current}
      onParent={choose}
      headingRef={heading}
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
  // A drawing of one decision would only repeat the title.
  if (all.length === 1) return article;

  return (
    <div className="space-y-8">
      <nav aria-label="Your decisions">
        <div className="flex items-center justify-between gap-4"><h2 className="text-[15px] leading-[21px] font-bold">What you decided</h2>{toggle}</div>
        <p className="mb-3 text-[13px] leading-[18px] text-soft">{provenLine(review.decisions)}</p>
        <div ref={drawing} onKeyDown={onKeyDown}>
          <DecisionTree
            title={review.title}
            tops={tops}
            isShut={isShut}
            draw={(one) => {
              const chosen = one === current;
              return (
                <div className={`${BLOCK} overflow-hidden ${chosen ? 'border-text bg-lift ring-1 ring-text ring-inset' : 'border-input'}`}>
                  <button type="button" data-decision={idOf(one)} aria-current={chosen} onClick={() => choose(one)} className={`${PRESS} flex min-h-10 gap-2 px-3 py-2 ${chosen ? 'font-medium' : ''}`}>
                    <DecisionWords branch={one} numbered={isTree} looked={isSeen(one)}>
                      <span className="mt-0.5 block text-[13px] leading-[18px] font-normal"><VerdictText {...one.item} calm={isCalm(review)} /></span>
                    </DecisionWords>
                  </button>
                  {folds.includes(one) && (
                    <button type="button" data-fold={idOf(one)} aria-expanded={!isShut(one)} onClick={() => setFold(one, isShut(one))} className={`${PRESS} flex min-h-10 items-center justify-between gap-2 border-t border-line px-3 text-[13px] text-soft`}>
                      {sizeOf(one)} more, all proven<ChevronDown aria-hidden className={`size-4 shrink-0 ${isShut(one) ? '' : 'rotate-180'}`} />
                    </button>
                  )}
                </div>
              );
            }}
          />
        </div>
      </nav>
      {article}
    </div>
  );
}

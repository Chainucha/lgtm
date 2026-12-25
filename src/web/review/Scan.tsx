import { Check } from 'lucide-react';
import { type KeyboardEvent, useRef, useState } from 'react';
import { byNeed, isProven, provenLine, splitDecision } from '../words.ts';
import { Article, isCalm, type LayoutProps, LookedButton } from './Article.tsx';
import { VerdictText } from './Verdict.tsx';

/** One decision at a time. You look at its proof, then come back to the list for the next one. */
export function Scan({ toggle, seen, see, ...parts }: LayoutProps) {
  const { review } = parts;
  const decisions = byNeed(review.decisions);
  const [chosen, setChosen] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const current = decisions.find(({ decision }) => decision.id === chosen) ?? decisions.find(({ decision }) => !seen.includes(decision.id)) ?? decisions[0]!;
  const { id } = current.decision;
  const next = decisions.find(({ decision }) => decision.id !== id && !seen.includes(decision.id));

  const choose = (to: string) => {
    setChosen(to);
    requestAnimationFrame(() => {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: window.innerWidth < 1024 ? 'start' : 'nearest' });
    });
  };
  const upAndDown = (event: KeyboardEvent<HTMLElement>) => {
    const by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!by) return;
    const buttons = [...event.currentTarget.querySelectorAll('button')];
    buttons[buttons.indexOf(document.activeElement as HTMLButtonElement) + by]?.focus();
    event.preventDefault();
  };
  const article = (
    <Article
      {...parts}
      judged={current}
      headingRef={heading}
      besideList={decisions.length > 1}
      looked={
        <LookedButton
          onClick={() => {
            see(id);
            if (next) choose(next.decision.id);
          }}
        >
          {next ? 'Looked at it, next one' : seen.includes(id) ? 'Looked at everything' : 'Looked at it'}
        </LookedButton>
      }
    />
  );
  // A list with one row would only repeat the title beside it.
  if (decisions.length === 1) return article;

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(260px,360px)_1fr]">
      <nav aria-label="Your decisions" className="lg:sticky lg:top-6 lg:max-h-[calc(100dvh-12rem)] lg:self-start lg:overflow-y-auto">
        <div className="flex items-center justify-between gap-4"><h2 className="text-[15px] leading-[21px] font-bold">What you decided</h2>{toggle}</div>
        <p className="mb-2 text-[13px] leading-[18px] text-soft">{provenLine(decisions)}</p>
        <ul onKeyDown={upAndDown} className="space-y-1">
          {decisions.map((judged) => {
            const looked = seen.includes(judged.decision.id);
            return (
              <li key={judged.decision.id}>
                <button
                  type="button"
                  aria-current={judged === current}
                  onClick={() => choose(judged.decision.id)}
                  className="flex w-full cursor-pointer gap-2 rounded-md border-l-2 border-transparent px-3 py-2 text-left hover:bg-panel focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-[current=true]:border-text aria-[current=true]:bg-panel aria-[current=true]:font-medium"
                >
                  <span className="min-w-0 flex-1">
                    {looked && <span className="sr-only">Looked at. </span>}
                    <span className={`line-clamp-2 break-words ${looked ? 'text-soft' : ''}`}>{splitDecision(judged.decision.text).title}</span>
                    {!isProven(judged) && <span className="block text-[13px] leading-[18px] font-normal"><VerdictText {...judged} calm={isCalm(review)} /></span>}
                  </span>
                  <Check aria-hidden className={`mt-0.5 size-4 shrink-0 text-soft ${looked ? '' : 'invisible'}`} />
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
      {article}
    </div>
  );
}

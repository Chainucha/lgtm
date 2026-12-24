import { type KeyboardEvent, useRef, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import type { Review } from '../api.ts';
import { byNeed, isProven, provenLine, splitDecision } from '../words.ts';
import { Comments } from './Comments.tsx';
import { Heading } from './Heading.tsx';
import { Proof } from './Proof.tsx';
import { VerdictText } from './Verdict.tsx';

export type LayoutProps = {
  review: Review;
  seen: string[];
  see: (id: string) => void;
  reload: () => Promise<void>;
  /** The question that the comment box of one decision opens with. */
  asking: { decision: string; label: string } | null;
  ask: (decision: string, label: string) => void;
};

/** One decision at a time. You look at its proof, then come back to the list for the next one. */
export function Scan({ review, seen, see, reload, asking, ask }: LayoutProps) {
  const decisions = byNeed(review.decisions);
  const [chosen, setChosen] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const current = decisions.find(({ decision }) => decision.id === chosen) ?? decisions.find(({ decision }) => !seen.includes(decision.id)) ?? decisions[0]!;
  const { id, text } = current.decision;
  const next = decisions.find(({ decision }) => decision.id !== id && !seen.includes(decision.id));
  const calm = !review.yourTurn && !review.canRetry;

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

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(260px,360px)_1fr]">
      <nav aria-label="Your decisions" onKeyDown={upAndDown} className="lg:sticky lg:top-6 lg:max-h-[calc(100dvh-12rem)] lg:self-start lg:overflow-y-auto">
        <h2 className="font-medium">What you decided</h2>
        <p className="mb-2 text-[13px] text-soft">{provenLine(decisions)}</p>
        <ul className="space-y-1">
          {decisions.map((judged) => (
            <li key={judged.decision.id}>
              <button
                type="button"
                aria-current={judged === current}
                onClick={() => choose(judged.decision.id)}
                className={`flex w-full cursor-pointer gap-2 rounded-md border px-3 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${judged === current ? 'border-primary bg-panel' : 'border-transparent hover:bg-panel'}`}
              >
                <span aria-hidden className="w-3 shrink-0 text-soft">{seen.includes(judged.decision.id) && '✓'}</span>
                <span className="min-w-0 flex-1">
                  {seen.includes(judged.decision.id) && <span className="sr-only">Looked at. </span>}
                  <span className={`line-clamp-2 break-words ${seen.includes(judged.decision.id) ? 'text-soft' : ''}`}>{splitDecision(judged.decision.text).title}</span>
                  {!isProven(judged) && <span className="block text-[13px]"><VerdictText {...judged} calm={calm} /></span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <article className="space-y-5 rounded-md border border-faint bg-panel/40 p-4 sm:p-5">
        <header className="space-y-2">
          <Heading ref={heading} text={text} />
          {!isProven(current) && <p><VerdictText {...current} calm={calm} /></p>}
        </header>
        <Proof key={`proof ${id}`} judged={current} review={review} reload={reload} goOn={(label) => ask(id, label)} />
        <div className="flex flex-wrap items-start gap-2">
          {!calm && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                see(id);
                if (next) choose(next.decision.id);
              }}
            >
              {next ? 'Looked at it, next one' : seen.includes(id) ? 'Looked at everything' : 'Looked at it'}
            </Button>
          )}
          <div className="min-w-0 has-[textarea]:w-full has-[ul]:w-full"><Comments key={id} review={review} decision={id} reload={reload} {...(asking?.decision === id && { label: asking.label })} /></div>
        </div>
      </article>
    </div>
  );
}

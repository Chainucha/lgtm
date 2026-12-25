import { Check, ChevronDown, GitMerge } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { YOU } from '../../core/loop.ts';
import type { PathLine } from '../../core/path.ts';
import { type Review, useKept } from '../api.ts';
import { rowOf } from '../shell/blocks.ts';
import { BLOCK } from '../shell/Blocks.tsx';
import { iconOf, LoopRow, LoopShape } from '../shell/LoopShape.tsx';
import { useWidth } from '../shell/useWidth.ts';
import { timeOf, whoIs } from '../words.ts';
import { Marked } from './Advice.tsx';
import { WaitHint } from './WaitHint.tsx';
import { cameTo, sayLine, sayStep, stateOf, triesOf, wentBack, whyAgain } from './story.ts';

const SHOWN = 8;
const QUIET = 'text-soft max-sm:h-10';

/** The steps of this task as a flowchart. What really happened, line by line, waits behind a button. */
export function Path({ review }: { review: Review }) {
  const [drawn, setDrawn] = useKept('flowchart', true);
  const [story, setStory] = useState(false);
  const id = useId();
  const again = whyAgain(review);
  return (
    <section aria-label="Steps" className="space-y-1 pt-2">
      {drawn ? <Flowchart review={review} /> : <StepNames review={review} />}
      {again && <p className="pt-1 text-[13px] leading-[18px] text-dim">{again}</p>}
      <div className="-ml-3 flex flex-wrap">
        <Button variant="ghost" size="sm" className={QUIET} aria-expanded={story} aria-controls={story ? id : undefined} onClick={() => setStory(!story)}>What happened<ChevronDown aria-hidden className={story ? 'rotate-180' : ''} /></Button>
        <Button variant="ghost" size="sm" className={QUIET} onClick={() => setDrawn(!drawn)}>{drawn ? 'Hide the flowchart' : 'Show the flowchart'}</Button>
      </div>
      {story && (
        <div id={id} className="grid grid-rows-[1fr] transition-[grid-template-rows] duration-180 ease-settle motion-reduce:transition-none starting:grid-rows-[0fr]">
          <div className="-mx-1 min-h-0 overflow-hidden px-1 pt-2">
            <Happened review={review} />
            {review.couldWaitFor !== null && <WaitHint command={`lgtm link ${review.id} --after ${review.couldWaitFor}`} />}
          </div>
        </div>
      )}
    </section>
  );
}

const StepNames = ({ review }: { review: Review }) => (
  <ol className="flex flex-wrap gap-x-5 gap-y-1">
    {review.steps.map((step, i) => (
      <li key={i} aria-current={step.state === 'now' ? 'step' : undefined} className={`flex items-center gap-1.5 ${step.state === 'now' ? 'font-bold' : 'text-soft'}`}>
        {step.state === 'past' && <><Check aria-hidden className="size-4" /><span className="sr-only">Done: </span></>}{step.name}
      </li>
    ))}
  </ol>
);

/** The border of the step it is on, by the colour of its words. */
const NOW = { 'text-red': 'border-red', 'text-amber': 'border-amber', 'text-text': 'border-text', 'text-dim': 'border-text' };

/** From left to right where all steps fit in one row, and from top to bottom where not. */
function Flowchart({ review }: { review: Review }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  const { loop, steps } = review;
  const now = Date.now();
  const row = rowOf(loop.length, width);
  const step = (i: number) => {
    const { name, who, does } = loop[i]!;
    const { text, tone } = stateOf(review, i, now);
    const Icon = does === 'merge' ? GitMerge : iconOf(who);
    const { state } = steps[i]!;
    const look = state === 'now' ? `border-2 bg-lift ${NOW[tone]}` : cameTo(review, i) ? 'border-input' : 'border-dashed border-input';
    const said = <span aria-hidden className={`text-[13px] leading-[18px] ${tone} ${state === 'now' ? 'font-medium' : ''}`}>{text}</span>;
    return (
      <div aria-current={state === 'now' ? 'step' : undefined} className={`${BLOCK} ${look} flex px-3 ${row ? 'flex-col justify-center py-2' : 'h-14 items-center gap-3'}`}>
        <span className={`flex min-w-0 flex-1 items-center ${row ? 'flex-none gap-2' : 'gap-3'} ${state === 'next' ? 'text-soft' : ''}`}>
          <Icon aria-hidden className="size-5 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className={`${row ? 'line-clamp-2' : 'block truncate'} leading-[21px] ${state === 'now' ? 'font-bold' : 'font-medium'}`}>{name}</span>
            {/* Below the name, so a long name on a phone keeps the whole width. */}
            {!row && <span className="flex justify-between gap-2 text-[13px] leading-[18px] text-soft"><span className="truncate">{whoIs(who)}</span>{text && <span className="shrink-0">{said}</span>}</span>}
          </span>
          {state === 'past' && <Check aria-hidden className="size-4 shrink-0 text-soft" />}
        </span>
        {row && <span className="truncate text-[13px] leading-[18px] text-soft">{whoIs(who)}</span>}
        {row && text && said}
        <span className="sr-only">{sayStep(review, i, now)}</span>
      </div>
    );
  };
  const parts = { steps: loop, label: 'How the steps hang together', step, note: (i: number) => triesOf(review, i), lit: (i: number) => wentBack(review, i), came: (i: number) => cameTo(review, i) };
  return <div ref={ref}>{width > 0 && (row ? <LoopRow {...parts} {...row} /> : <LoopShape {...parts} look="path" />)}</div>;
}

function Happened({ review }: { review: Review }) {
  const [all, setAll] = useState(false);
  const { path } = review;
  const earlier = path.length - SHOWN;
  const shown = all ? path : path.slice(-SHOWN);
  const ran = review.state !== 'ready' || path.some(({ go }) => go && go.went !== 'now');
  return (
    <div className="min-w-0 space-y-2">
      {!ran && <p className="text-soft">No step has run yet.</p>}
      {earlier > 0 && <Button variant="ghost" size="sm" className="-ml-3" aria-expanded={all} onClick={() => setAll(!all)}>{all ? `Hide ${earlier} earlier` : `Show ${earlier} earlier`}</Button>}
      <ol className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2">
        {shown.map((line, i) => <Line key={path.length - shown.length + i} line={line} review={review} />)}
      </ol>
    </div>
  );
}

function Line({ line, review }: { line: PathLine; review: Review }) {
  const { at, go, why, proof } = line;
  if (go?.went === 'now') {
    return (
      <li aria-current="step" className="col-span-2 grid grid-cols-subgrid font-medium">
        <span className="text-[13px] leading-[21px]">Now</span>
        <div className="min-w-0 break-words">
          <p>{sayLine(line, review.loop)}</p>
          <p className="text-[13px] leading-[18px] font-normal text-dim">Since {timeOf(at)}</p>
        </div>
      </li>
    );
  }
  // Why something went well is only the worker's word, so it waits with what was handed over.
  const quiet = go?.went === 'passed' && review.loop.find(({ id }) => id === go.step)?.who !== YOU;
  const handed = [...(quiet && why ? [why] : []), ...proof];
  return (
    <li className="col-span-2 grid grid-cols-subgrid">
      <time className="text-[13px] leading-[21px] text-dim tabular-nums">{timeOf(at)}</time>
      <div className="min-w-0 break-words">
        <p>{sayLine(line, review.loop)}</p>
        {why && !quiet && <Marked text={why} className="text-[13px] leading-[18px] text-soft" />}
        {handed.length > 0 && (
          <details className="text-[13px] leading-[18px] text-soft">
            <summary>What was handed over</summary>
            <pre className="py-2 font-sans break-words whitespace-pre-wrap">{handed.join('\n')}</pre>
          </details>
        )}
      </div>
    </li>
  );
}

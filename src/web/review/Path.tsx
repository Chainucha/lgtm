import { Check } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { YOU } from '../../core/loop.ts';
import type { PathLine } from '../../core/path.ts';
import type { Review } from '../api.ts';
import { iconOf, LoopShape } from '../shell/LoopShape.tsx';
import { timeOf, whoIs } from '../words.ts';
import { Marked } from './Advice.tsx';
import { WaitHint } from './WaitHint.tsx';
import { sayLine, sayStep, stateOf, triesOf, wentBack, whyAgain } from './story.ts';

const SHOWN = 8;

/** The steps of this task, and behind one button how they hang together and what really happened. */
export function Path({ review }: { review: Review }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const again = whyAgain(review);
  return (
    <section aria-label="Steps">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
        <ol className="flex flex-wrap gap-x-5 gap-y-1">
          {review.steps.map((step, i) => (
            <li key={i} aria-current={step.state === 'now' ? 'step' : undefined} className={`flex items-center gap-1.5 ${step.state === 'now' ? 'font-bold' : 'text-soft'}`}>
              {step.state === 'past' && <><Check aria-hidden className="size-4" /><span className="sr-only">Done: </span></>}{step.name}
            </li>
          ))}
        </ol>
        <Button variant="ghost" size="sm" className="max-sm:-ml-3" aria-expanded={open} aria-controls={open ? id : undefined} onClick={() => setOpen(!open)}>{open ? 'Hide the path' : 'Show the path'}</Button>
      </div>
      {again && <p className="text-[13px] leading-[18px] text-dim">{again}</p>}
      {open && (
        <div id={id} className="grid grid-rows-[1fr] transition-[grid-template-rows] duration-180 ease-settle motion-reduce:transition-none starting:grid-rows-[0fr]">
          <div className="-mx-1 min-h-0 overflow-hidden px-1">
            <div className="grid gap-8 pt-6 pb-2 lg:grid-cols-[39rem_minmax(0,1fr)]">
              <Drawing review={review} />
              <Happened review={review} />
            </div>
            {review.couldWaitFor !== null && <WaitHint command={`lgtm link ${review.id} --after ${review.couldWaitFor}`} />}
          </div>
        </div>
      )}
    </section>
  );
}

function Drawing({ review }: { review: Review }) {
  const { loop, steps } = review;
  const now = Date.now();
  const step = (i: number) => {
    const { name, who } = loop[i]!;
    const { text, tone } = stateOf(review, i, now);
    const Icon = iconOf(who);
    const { state } = steps[i]!;
    return (
      <div className={`flex h-16 items-center gap-3 rounded-lg px-3 ${state === 'now' ? 'bg-lift' : ''}`}>
        <span aria-hidden className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${state === 'next' ? 'bg-panel text-dim' : 'bg-secondary'}`}><Icon className="size-5" /></span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate ${state === 'now' ? 'font-bold' : 'font-medium'} ${state === 'next' ? 'text-soft' : ''}`}>{name}</span>
          <span className="block truncate text-[13px] leading-[18px] text-soft">{whoIs(who)}</span>
        </span>
        <span aria-hidden className={`max-w-24 shrink-0 text-right text-[13px] leading-[18px] sm:max-w-none ${tone} ${state === 'now' ? 'font-medium' : ''}`}>
          {text || (state === 'past' && <Check className="size-4 text-soft" />)}
        </span>
        <span className="sr-only">{sayStep(review, i, now)}</span>
      </div>
    );
  };
  return <LoopShape steps={loop} label="How the steps hang together" look="path" step={step} note={(i) => triesOf(review, i)} lit={(i) => wentBack(review, i)} />;
}

function Happened({ review }: { review: Review }) {
  const [all, setAll] = useState(false);
  const { path } = review;
  const earlier = path.length - SHOWN;
  const shown = all ? path : path.slice(-SHOWN);
  const ran = review.state !== 'ready' || path.some(({ go }) => go && go.went !== 'now');
  return (
    <div className="min-w-0 space-y-2">
      <h2 className="text-[15px] leading-[21px] font-bold">What happened</h2>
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

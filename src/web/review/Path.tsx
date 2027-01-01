import { Check, GitMerge } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { linkCommand } from '../../core/links.ts';
import { YOU } from '../../core/loop.ts';
import type { PathLine } from '../../core/path.ts';
import type { Review } from '../api.ts';
import { rowOf } from '../shell/blocks.ts';
import { BLOCK } from '../shell/Blocks.tsx';
import { iconOf, LoopRow, LoopShape } from '../shell/LoopShape.tsx';
import { Sheet } from '../shell/Sheet.tsx';
import { useWidth } from '../shell/useWidth.ts';
import { lasted, timeOf, whoIs } from '../words.ts';
import { Marked } from './Advice.tsx';
import { Models } from './Models.tsx';
import { SwarmAgents } from './Swarm.tsx';
import { TimesLine } from './Since.tsx';
import { WaitHint } from './WaitHint.tsx';
import { cameTo, sayLine, sayModel, sayStep, stateOf, triesOf, wentBack, whyAgain } from './story.ts';
import type { ModelChoices } from './useModelChoices.ts';

const SHOWN = 8;

/** All steps with their names, their models, how long they took, and what really happened. */
export function StepsSheet({ review, choices, onClose }: { review: Review; choices: ModelChoices; onClose: () => void }) {
  const again = whyAgain(review);
  return (
    <Sheet title="Steps" wide onClose={onClose}>
      <div className="space-y-6">
        <Flowchart review={review} />
        <div className="space-y-1">
          {again && <p className="text-small text-soft">{again}</p>}
          <TimesLine times={review.times} open={review.open} />
          {review.couldWaitFor !== null && <WaitHint command={linkCommand(review.id, review.couldWaitFor)} />}
        </div>
        <SwarmAgents review={review} />
        <Models review={review} choices={choices} />
        <StepTimes review={review} />
        <section className="space-y-2">
          <h3 className="text-label font-bold">What happened</h3>
          <Happened review={review} />
        </section>
      </div>
    </Sheet>
  );
}

/** Waiting that is shorter than this is only lgtm going from one step to the next. */
const WAIT_SHOWN = 60_000;
/** The two kinds of work differ by fill and outline, not by colour. */
const WORK = { agent: 'bg-soft', checks: 'border border-soft' };

/** One row for each step. The bars compare the work only, because a night of yours would flatten them. */
function StepTimes({ review: { times, loop } }: { review: Review }) {
  const rows = times.steps.flatMap(({ step, agent, checks, you, waits }) => {
    const parts = ([['agent', agent], ['checks', checks], ['you', you], ['waiting', waits < WAIT_SHOWN ? 0 : waits]] as const).filter(([, ms]) => ms > 0);
    return parts.length ? [{ step, parts, work: { agent, checks } }] : [];
  });
  const longest = Math.max(...rows.map(({ work }) => work.agent + work.checks), 1);
  if (!rows.length) return null;
  return (
    <section className="space-y-2">
      <h3 className="text-label font-bold">Time per step</h3>
      <ul className="grid grid-cols-[fit-content(40%)_minmax(0,1fr)] gap-x-4 gap-y-3">
        {rows.map(({ step, parts, work }) => (
          <li key={step} className="col-span-2 grid grid-cols-subgrid">
            <span className="break-words">{loop.find(({ id }) => id === step)?.name}</span>
            <div className="min-w-0 space-y-1">
              <p className="flex flex-wrap gap-x-3 text-small text-soft">
                {parts.map(([what, ms]) => (
                  <span key={what} className="flex items-center gap-1.5">
                    {(what === 'agent' || what === 'checks') && <span aria-hidden className={`size-2 shrink-0 rounded-xs ${WORK[what]}`} />}
                    <span>{what === 'checks' && loop.find(({ id }) => id === step)?.does === 'merge' ? 'lgtm' : what} {lasted(ms)}</span>
                    <span className="sr-only">,</span>
                  </span>
                ))}
              </p>
              {work.agent + work.checks > 0 && (
                <div aria-hidden className="flex h-2 max-w-md gap-0.5">
                  {(['agent', 'checks'] as const).map((what) => work[what] > 0 && <span key={what} className={`min-w-1 rounded-xs ${WORK[what]}`} style={{ width: `${(work[what] / longest) * 100}%` }} />)}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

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
    const said = <span aria-hidden className={`text-small ${tone} ${state === 'now' ? 'font-medium' : ''}`}>{text}</span>;
    return (
      <div aria-current={state === 'now' ? 'step' : undefined} className={`${BLOCK} ${look} flex px-3 ${row ? 'flex-col justify-center py-2' : 'h-14 items-center gap-3'}`}>
        <span className={`flex min-w-0 flex-1 items-center ${row ? 'flex-none gap-2' : 'gap-3'} ${state === 'next' ? 'text-soft' : ''}`}>
          <Icon aria-hidden className="size-5 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className={`${row ? 'line-clamp-2' : 'block truncate'} ${state === 'now' ? 'font-bold' : 'font-medium'}`}>{name}</span>
            {/* Below the name, so a long name on a phone keeps the whole width. */}
            {!row && <span className="flex justify-between gap-2 text-small text-soft"><span className="truncate">{whoIs(who)}</span>{text && <span className="shrink-0">{said}</span>}</span>}
          </span>
          {state === 'past' && <Check aria-hidden className="size-4 shrink-0 text-soft" />}
        </span>
        {row && <span className="truncate text-small text-soft">{whoIs(who)}</span>}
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
  const ran = (review.state !== 'queued' && review.state !== 'ready') || path.some(({ go }) => go && go.went !== 'now');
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
        <span className="text-small">Now</span>
        <div className="min-w-0 break-words">
          <p>{sayLine(line, review.loop)}</p>
          <p className="text-small font-medium text-soft">Since {timeOf(at)}</p>
        </div>
      </li>
    );
  }
  // Why something went well is only the worker's word, so it waits with what was handed over.
  const quiet = go?.went === 'passed' && review.loop.find(({ id }) => id === go.step)?.who !== YOU;
  const handed = [...(quiet && why ? [why] : []), ...proof];
  const model = sayModel(line);
  return (
    <li className="col-span-2 grid grid-cols-subgrid">
      <time className="text-small text-soft tabular-nums">{timeOf(at)}</time>
      <div className="min-w-0 break-words">
        <p>{sayLine(line, review.loop)}</p>
        {model && <p className="text-small text-soft">{model}</p>}
        {why && !quiet && <Marked text={why} className="text-small text-soft" />}
        {handed.length > 0 && (
          <details className="text-small text-soft">
            <summary>What was handed over</summary>
            <pre className="py-2 font-sans break-words whitespace-pre-wrap">{handed.join('\n')}</pre>
          </details>
        )}
      </div>
    </li>
  );
}

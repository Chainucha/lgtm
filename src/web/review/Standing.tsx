import { isHere, type Review, type SessionLine, type TaskLine } from '../api.ts';
import { StopWaiting } from '../graph/StopWaiting.tsx';
import { BLOCK } from '../shell/Blocks.tsx';
import { ShowTaskTerminal } from '../ShowTerminal.tsx';
import { ALERT_TEXT, isProven } from '../words.ts';
import { addressOf, readable } from '../work.ts';
import { PullRequestLink } from './Away.tsx';
import { readDecisions } from './decided.ts';
import { DecisionTree, DecisionWords } from './DecisionTree.tsx';
import { type Standing, tasksIn } from './standing.ts';
import { VerdictText } from './Verdict.tsx';

type Props = { review: Review; standing: Standing; tasks: TaskLine[]; asker: SessionLine | null; hasTerminal: boolean };

/** How a task stands that you can't say yes to now, in one sentence, with what you can do about it. */
export function Stands({ review, standing: { lead, text, tone }, tasks, asker, hasTerminal }: Props) {
  const named = tasksIn(review.now);
  const others = review.state === 'queued' || review.state === 'ready' || review.state === 'paused' ? tasks.filter(({ id }) => named.includes(id)) : [];
  const inTerminal = review.state === 'running' && tone === 'amber';
  // Below it stands what failed, and that says more.
  const shown = review.canRetry && !review.overLimit && !review.rounds && review.checks.some(({ ok }) => !ok) ? '' : text;
  const ended = !review.open && tone === 'grey';
  return (
    <section aria-label="How it stands" className="space-y-4">
      <div role="status">
        <h2 className={`break-words ${ended ? 'text-label text-soft' : 'text-lead'} ${tone === 'grey' ? '' : ALERT_TEXT[tone]}`}>{lead}</h2>
        {shown && <p className="break-words text-soft">{shown}</p>}
        {review.state === 'queued' && <a href="#/queue" className="rounded-sm text-soft underline underline-offset-4 hover:text-text focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">See the queue</a>}
      </div>
      {asker?.said && <p className="max-h-60 overflow-y-auto rounded-lg bg-raised px-4 py-3 break-words whitespace-pre-wrap">{readable(asker.said)}</p>}
      {others.map(({ id, title, now, state, contest }) => (
        <div key={id} className="space-y-3">
          <a href={addressOf({ id, ...(contest && { contest }) })} className={`${BLOCK} block border-input px-4 py-3 hover:bg-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`}>
            <span className="block font-medium break-words">{title}</span>
            <span className="block text-small text-soft">Task {id}. {now}</span>
            {review.afterWhy?.[id] && <span className="mt-1 block break-words">Why: {review.afterWhy[id]}</span>}
          </a>
          {state === 'abandoned' && review.after.includes(id) && <StopWaiting task={review.id} other={id} />}
        </div>
      ))}
      {review.pullRequest && <PullRequestLink pullRequest={review.pullRequest} />}
      {!isHere() && inTerminal && <p>{asker ? 'Answer it' : 'Go on'} in the terminal on your computer.</p>}
      {isHere() && hasTerminal && !review.canRetry && <ShowTaskTerminal task={review.id} />}
    </section>
  );
}

/** What it is about, while there is nothing to walk through. */
export function Decided({ review, titled }: { review: Review; titled: boolean }) {
  const { tops, isTree } = readDecisions(review.decisions);
  const checked = review.run !== null;
  return (
    <section className="space-y-3">
      <h2 className="text-label font-bold">What you decided{!checked && ', not checked yet'}</h2>
      <DecisionTree
        title={titled ? review.title : undefined}
        tops={tops}
        draw={(one) => (
          <p className={`${BLOCK} flex gap-2 border-input px-3 py-2`}>
            <DecisionWords branch={one} numbered={isTree} whole>
              {checked && <span className="mt-0.5 block text-small"><VerdictText {...one.item} calm={!review.canRetry || isProven(one.item)} /></span>}
            </DecisionWords>
          </p>
        )}
      />
    </section>
  );
}

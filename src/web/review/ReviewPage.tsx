import { Check } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Loading } from '@/components/Loading.tsx';
import { Button } from '@/components/ui/button.tsx';
import { type Review, type TaskLine, useKept, useReview } from '../api.ts';
import { ShowTaskTerminal } from '../ShowTerminal.tsx';
import { ALERT_TEXT, splitDecision } from '../words.ts';
import { Advice } from './Advice.tsx';
import { isCalm } from './Article.tsx';
import { draftsOf } from './Comments.tsx';
import { Decide } from './Decide.tsx';
import { More } from './More.tsx';
import { Scan } from './Scan.tsx';
import { Tour } from './Tour.tsx';

function Head({ review }: { review: Review }) {
  const { site } = review;
  return (
    <div className="space-y-3">
      <div className="space-y-1">
        <h1 className="text-[20px] leading-[26px] font-bold break-words">{review.title}</h1>
        <p className="text-soft">{review.project}, task {review.id}</p>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p role="status" className={`min-w-0 break-words ${ALERT_TEXT[review.alert]}`}>{review.now}</p>
          {review.asksInTerminal && <ShowTaskTerminal task={review.id} />}
        </div>
      </div>
      <ol aria-label="Steps" className="flex flex-wrap gap-x-5 gap-y-1">
        {review.steps.map((step) => (
          <li key={step.name} aria-current={step.state === 'now' ? 'step' : undefined} className={`flex items-center gap-1.5 ${step.state === 'now' ? 'font-bold' : 'text-soft'}`}>
            {step.state === 'past' && <><Check aria-hidden className="size-4" /><span className="sr-only">Done: </span></>}{step.name}
          </li>
        ))}
      </ol>
      {site && (
        <p className="text-soft">
          {site.running
            ? <a href={site.address} target="_blank" rel="noreferrer" className="rounded-md text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">Open this task’s site, {site.address}</a>
            : <>This task’s site is not running. Start it in <span className="break-all">{review.folder}</span> with <code className="font-mono text-text">{site.start}</code></>}
        </p>
      )}
      {review.overlaps.map((overlap) => (
        <p key={overlap.task} className="text-amber">
          Task {overlap.task}, {overlap.title}, changes the same lines in {overlap.files.join(', ')}. Merge one of them first.
        </p>
      ))}
    </div>
  );
}

/** True while a comment is typed but not saved. */
function useDrafts(review: Review | null): boolean {
  const look = () => !!review && draftsOf(review).length > 0;
  const [drafts, setDrafts] = useState(look);
  useEffect(() => {
    const change = () => setDrafts(look());
    change();
    window.addEventListener('lgtm-kept', change);
    return () => window.removeEventListener('lgtm-kept', change);
  }, [review]);
  return drafts;
}

function NotYet({ review }: { review: Review }) {
  return (
    <div className="space-y-3">
      <p className="text-soft">Not checked yet. You don't need to do anything now.</p>
      <h2 className="text-[15px] leading-[21px] font-bold">What you decided</h2>
      <ol className="list-decimal space-y-2 pl-5">
        {review.decisions.map(({ decision }) => {
          const { title, details } = splitDecision(decision.text);
          return <li key={decision.id} className="max-w-[80ch] break-words">{title}{details && <span className="block whitespace-pre-line text-soft">{details}</span>}</li>;
        })}
      </ol>
    </div>
  );
}

export function ReviewPage({ id, changedAt, next }: { id: number; changedAt: number | undefined; next: TaskLine | null }) {
  const { review, problem, load } = useReview(id, changedAt);
  const [layout, setLayout] = useKept<string>('layout', 'scan');
  // What you looked at belongs to one version of the code. A new version starts at zero.
  const [seen, setSeen] = useKept<string[]>(`seen.${id}.${review?.version ?? ''}`, []);
  // The button moves when the layout changes, so it takes the focus along.
  const [switched, setSwitched] = useState(false);
  const [asking, setAsking] = useState<{ decision: string; label: string } | null>(null);
  const drafts = useDrafts(review);
  if (!review) {
    return (
      <main className="mx-auto w-full max-w-6xl p-4 sm:p-6">
        {problem ? <p role="alert">{problem}. <a href="#/" className="text-primary underline underline-offset-4">All work</a></p> : <Loading />}
      </main>
    );
  }

  const all = layout === 'tour';
  const toggle = review.decisions.length > 1 && (
    <Button
      key={layout}
      autoFocus={switched}
      variant="ghost"
      size="sm"
      onClick={() => {
        setSwitched(true);
        setLayout(all ? 'scan' : 'tour');
      }}
    >
      {all ? 'One at a time' : 'Open all'}
    </Button>
  );
  const parts = {
    toggle, review, seen, reload: load, asking,
    see: (one: string) => !seen.includes(one) && setSeen([...seen, one]),
    ask: (decision: string, label: string) => setAsking(label ? { decision, label } : null),
  };
  return (
    <>
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-8 p-4 sm:p-6">
        {problem && <p role="alert" className="text-red">{problem}</p>}
        <Head review={review} />
        <Advice review={review} reload={load} />
        {review.decisions.length === 0
          ? <p className="text-soft">No decisions were written down for this task.{review.files.length > 0 && ' Look at the code below.'}</p>
          : isCalm(review) && review.run === null
            ? <NotYet review={review} />
            : all && review.decisions.length > 1 ? <Tour {...parts} /> : <Scan {...parts} />}
        <More review={review} reload={load} />
      </main>
      <Decide review={review} seen={seen} drafts={drafts} next={next} terminalClosed={review.terminalClosed} reload={load} />
    </>
  );
}

import { useEffect, useState } from 'react';
import { Loading } from '@/components/Loading.tsx';
import { Button } from '@/components/ui/button.tsx';
import { type Review, send, type TaskLine, useKept, useReview } from '../api.ts';
import { BLOCK } from '../shell/Blocks.tsx';
import { ShowTaskTerminal } from '../ShowTerminal.tsx';
import { ALERT_TEXT, troubleLine } from '../words.ts';
import { Advice } from './Advice.tsx';
import { isCalm } from './Article.tsx';
import { draftsOf } from './Comments.tsx';
import { Decide } from './Decide.tsx';
import { readDecisions } from './decided.ts';
import { DecisionTree, DecisionWords } from './DecisionTree.tsx';
import { More } from './More.tsx';
import { Path } from './Path.tsx';
import { Question } from './Question.tsx';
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
      <Path review={review} />
      {site && (
        <p className="text-soft">
          {site.running
            ? <a href={site.address} target="_blank" rel="noreferrer" className="rounded-md text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">Open this task’s site, {site.address}</a>
            : <>This task’s site is not running. Start it in <span className="break-all">{review.folder}</span> with <code className="font-mono text-text">{site.start}</code></>}
        </p>
      )}
      {review.mergeTrouble && <p className="break-words text-amber">{troubleLine(review.mergeTrouble)}</p>}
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
  const { tops, isTree } = readDecisions(review.decisions);
  return (
    <div className="space-y-3">
      <p className="text-soft">Not checked yet. You don't need to do anything now.</p>
      <h2 className="text-[15px] leading-[21px] font-bold">What you decided</h2>
      <DecisionTree title={review.title} tops={tops} draw={(one) => <p className={`${BLOCK} flex gap-2 border-input px-3 py-2`}><DecisionWords branch={one} numbered={isTree} whole /></p>} />
    </div>
  );
}

export function ReviewPage({ id, changedAt, next }: { id: number; changedAt: number | undefined; next: TaskLine | null }) {
  const { review, problem, load } = useReview(id, changedAt);
  const [layout, setLayout] = useKept<string>('layout', 'scan');
  // lgtm keeps what you looked at. This is only what it has not told back yet.
  const [justSeen, setJustSeen] = useState<string[]>([]);
  // The button moves when the layout changes, so it takes the focus along.
  const [switched, setSwitched] = useState(false);
  const [asking, setAsking] = useState<{ decision: string; label: string } | null>(null);
  // Kept here, because the question itself is gone as soon as its answer is saved.
  const [notTold, setNotTold] = useState(false);
  const drafts = useDrafts(review);
  if (!review) {
    return (
      <main className="mx-auto w-full max-w-6xl p-4 sm:p-6">
        {problem ? <p role="alert">{problem}. <a href="#/" className="text-primary underline underline-offset-4">All work</a></p> : <Loading />}
      </main>
    );
  }

  const seen = review.decisions.flatMap(({ decision, look, looked }) => (looked || justSeen.includes(look) ? [decision.id] : []));
  const see = (id: string) => {
    const one = review.decisions.find(({ decision }) => decision.id === id);
    if (!one || seen.includes(id)) return;
    setJustSeen((before) => [...before, one.look]);
    // When this fails, the look still counts on this page, and you only look once more on another device.
    send('POST', `/api/tasks/${review.id}/looks`, { decision: id, look: one.look }).catch(() => {});
  };
  const all = layout === 'tour';
  const toggle = review.decisions.length > 1 && (
    <Button
      key={layout}
      autoFocus={switched}
      variant="ghost"
      size="sm"
      className="max-sm:h-10"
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
    see,
    ask: (decision: string, label: string) => setAsking(label ? { decision, label } : null),
  };
  return (
    <>
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-8 p-4 sm:p-6">
        {problem && <p role="alert" className="text-red">{problem}</p>}
        <Head review={review} />
        {review.question && <Question key={review.question} review={review} question={review.question} told={(told) => setNotTold(!told)} reload={load} />}
        {notTold && !review.question && <p role="alert" className="text-amber">Your answer is saved, but the terminal that asked could not be reached. It reads your answer when you tell it to go on.</p>}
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

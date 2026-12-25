import { ChevronDown, ChevronLeft } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { isHere, type Review, type SessionLine, type TaskLine, useReview, useSlow } from '../api.ts';
import { StopWaiting } from '../graph/StopWaiting.tsx';
import { BLOCK } from '../shell/Blocks.tsx';
import { Sheet } from '../shell/Sheet.tsx';
import { StepRow } from '../shell/StepRow.tsx';
import { Told } from '../SessionRow.tsx';
import { ShowTaskTerminal } from '../ShowTerminal.tsx';
import { ALERT_TEXT, count } from '../words.ts';
import { Advice } from './Advice.tsx';
import { type Said, SaidBar, WalkBar } from './Bar.tsx';
import { Checks } from './Checks.tsx';
import { type Asking, ChangeSheet, useChanges } from './Comments.tsx';
import { readDecisions } from './decided.ts';
import { DecisionsSheet } from './DecisionsSheet.tsx';
import { DecisionTree, DecisionWords } from './DecisionTree.tsx';
import { HeadsUp, HeadsUpRow } from './HeadsUp.tsx';
import { thingsToKnow } from './know.ts';
import { More } from './More.tsx';
import { StepsSheet } from './Path.tsx';
import { Question } from './Question.tsx';
import { RetryBar, RetryNote } from './Retry.tsx';
import { TimesLine } from './Since.tsx';
import { stateOf } from './story.ts';
import { StopView } from './Stops.tsx';
import { useSending } from './useSending.ts';
import { useWalk } from './useWalk.ts';

const COLUMN = 'mx-auto w-full max-w-180 flex-1 px-4 pb-8 sm:px-6';
const TOP_BUTTON = 'text-label text-soft hover:text-text';

const Back = () => <Button asChild variant="ghost" className={`-ml-3 h-11 gap-1 pr-3 pl-2 ${TOP_BUTTON}`}><a href="#/"><ChevronLeft aria-hidden className="size-5" />Work</a></Button>;

type Around = {
  /** What needs you after this one. */
  next: TaskLine | null;
  tasks: TaskLine[];
  chat: SessionLine | null;
};
type Props = Around & { id: number; changedAt: number | undefined };

export function ReviewPage({ id, changedAt, ...around }: Props) {
  const { review, problem, load } = useReview(id, changedAt);
  const slow = useSlow(!review && !problem);
  if (review) return <Task review={review} problem={problem} reload={load} {...around} />;
  return (
    <main className={COLUMN}>
      <div className="flex h-12 items-center"><Back /></div>
      {problem && <p role="alert" className="py-4 text-lead">{problem}</p>}
      {slow && (
        <div role="status" className="space-y-4 pt-2 motion-safe:animate-pulse">
          <span className="sr-only">Loading</span>
          <div aria-hidden className="h-8 w-3/4 rounded-md bg-panel" />
          <div aria-hidden className="h-8 rounded-md bg-panel" />
          <div aria-hidden className="h-[40dvh] rounded-lg bg-panel" />
        </div>
      )}
    </main>
  );
}

type Open = 'steps' | 'decisions' | 'known' | Asking | null;

/** One task. While it is your turn it is a walk from stop to stop, and else it says how it stands. */
function Task({ review, problem, next, tasks, chat, reload }: Around & { review: Review; problem: string | null; reload: () => Promise<void> }) {
  const changes = useChanges(review);
  const walk = useWalk(review, changes.length > 0);
  const sending = useSending(reload);
  const [looks, setLooks] = useState<Record<string, number>>({});
  const [open, setOpen] = useState<Open>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const [told, setTold] = useState('');
  const { stop, stops } = walk;
  // Its agent can ask something that the task itself doesn't know about.
  const asker = review.open && review.alert === 'grey' && chat?.state === 'waiting' ? chat : null;
  const known = review.yourTurn ? thingsToKnow(review) : [];
  const now = Math.max(0, review.steps.findIndex(({ state }) => state === 'now'));
  const checked = review.yourTurn || review.canRetry || review.run !== null;
  const props = { review, walk, sending, changes, known, looks, onAsk: setOpen, onLook: (decision: string, at: number) => setLooks((last) => ({ ...last, [decision]: at })) };
  const close = () => setOpen(null);
  return (
    <>
      <main className={COLUMN}>
        <div className="sticky top-0 z-10 -mx-4 flex h-12 items-center gap-2 bg-page px-4 sm:static">
          <Back />
          <p className="min-w-0 flex-1 truncate text-center text-small text-soft">{review.project}, task {review.id}</p>
          {stop && stops.length > 1 && checked
            ? <Button variant="ghost" className={`-mr-3 h-11 gap-1 px-3 tabular-nums ${TOP_BUTTON}`} aria-label={`Stop ${stops.indexOf(stop) + 1} of ${stops.length}. Show all decisions`} onClick={() => setOpen('decisions')}>{stops.indexOf(stop) + 1} of {stops.length}<ChevronDown aria-hidden /></Button>
            : <span aria-hidden className="w-16" />}
        </div>
        <h1 className="line-clamp-2 pt-1 text-title break-words" title={review.title}>{review.title}</h1>
        <div className="pt-1"><StepRow task={asker ? { ...review, alert: 'amber', asks: true } : review} says={asker ? 'Waits for you' : stateOf(review, now, Date.now()).text} onOpen={() => setOpen('steps')} /></div>
        {known.length > 0 && stop?.shows !== 'all' && <HeadsUpRow known={known} onOpen={() => setOpen('known')} />}
        <p role="status" className="sr-only">{told}</p>
        <div className="space-y-6 pt-3">
          {problem && <p role="alert" className="text-red">{problem}</p>}
          {!review.yourTurn && <Standing review={review} tasks={tasks} asker={asker} hasTerminal={review.asksInTerminal || (review.open && !!chat?.open)} reload={reload} />}
          {stop && checked ? <StopView key={stop.key} {...props} stop={stop} /> : review.decisions.length > 0 && <NotYet review={review} />}
          {!review.decisions.length && <p className="text-soft">No decisions were written down for this task.{review.files.length > 0 && ' Look at the code below.'}</p>}
          {!review.yourTurn && checked && walk.next && stop && <Button size="lg" variant="outline" className="w-full" onClick={() => walk.go(stops[(stops.indexOf(stop) + 1) % stops.length]!)}>Next decision</Button>}
          <More review={review} sending={sending} reload={reload} onAsk={setOpen} />
          {!review.open && <TimesLine times={review.times} open={false} />}
        </div>
      </main>
      {review.canRetry ? <RetryBar review={review} sending={sending} />
        : review.yourTurn && stop ? <WalkBar {...props} stop={stop} reload={reload} onSaid={setSaid} tell={setTold} />
          : said && <SaidBar review={review} said={said} next={next} />}
      {open === 'steps' && <StepsSheet review={review} onClose={close} />}
      {open === 'decisions' && <DecisionsSheet review={review} walk={walk} changes={changes.length} onClose={close} />}
      {open === 'known' && <Sheet title={`${count(known.length, 'thing')} to know before your yes`} onClose={close}><HeadsUp review={review} known={known} sending={sending} onAsk={setOpen} /></Sheet>}
      {typeof open === 'object' && open && <ChangeSheet review={review} asking={open} reload={reload} onClose={close} />}
    </>
  );
}

/** How a task stands that you can't say yes to now, and what you can do about it. */
type StandingProps = { review: Review; tasks: TaskLine[]; asker: SessionLine | null; hasTerminal: boolean; reload: () => Promise<void> };
function Standing({ review, tasks, asker, hasTerminal, reload }: StandingProps) {
  // Kept here, because the question itself is gone as soon as its answer is saved.
  const [notTold, setNotTold] = useState(false);
  const before = review.state === 'ready' ? tasks.filter(({ id, state }) => review.after.includes(id) && state !== 'done') : [];
  const terminal = hasTerminal && (isHere() ? <ShowTaskTerminal task={review.id} /> : (asker || review.asksInTerminal) && !review.question && !review.canRetry && <p>Go on in the terminal on your computer.</p>);
  return (
    <div className="space-y-6">
      <div className="space-y-3 empty:hidden">
        {!review.question && <p role="status" className={`break-words ${ALERT_TEXT[asker ? 'amber' : review.alert]}`}>{asker ? 'Waits for you in the terminal' : review.now}</p>}
        {asker && <dl><Told label="It said" text={asker.said} /></dl>}
        {before.map(({ id, title, state }) => (
          <div key={id} className="space-y-3">
            <p><a href={`#/task/${id}`} className="text-primary underline underline-offset-4">Open task {id}, {title}</a></p>
            {state === 'abandoned' && <StopWaiting task={review.id} other={id} />}
          </div>
        ))}
        {!review.question && terminal}
      </div>
      {review.question && <><Question key={review.question} review={review} question={review.question} told={(told) => setNotTold(!told)} reload={reload} />{terminal}</>}
      {notTold && !review.question && <p role="alert" className="text-amber">Your answer is saved, but the terminal that asked could not be reached. It reads your answer when you tell it to go on.</p>}
      {review.canRetry && review.checks.some(({ ok }) => !ok) && <Checks review={review} />}
      <Advice review={review} reload={reload} />
      {review.canRetry && <RetryNote review={review} />}
    </div>
  );
}

function NotYet({ review }: { review: Review }) {
  const { tops, isTree } = readDecisions(review.decisions);
  return (
    <section className="space-y-3">
      <h2 className="text-label font-bold">What you decided, not checked yet</h2>
      <DecisionTree title={review.title} tops={tops} draw={(one) => <p className={`${BLOCK} flex gap-2 border-input px-3 py-2`}><DecisionWords branch={one} numbered={isTree} whole /></p>} />
    </section>
  );
}

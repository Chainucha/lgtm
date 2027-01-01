import { ChevronDown, ChevronLeft } from 'lucide-react';
import { useRef, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { type Review, type SessionLine, type TaskLine, useReview, useSlow } from '../api.ts';
import { PartsRow, partsAddress } from '../parts/PartsRow.tsx';
import { PartsView } from '../parts/PartsView.tsx';
import { HeaderTools } from '../shell/HeaderTools.tsx';
import { useReviewKeys } from '../shell/letterKeys.ts';
import { Sheet } from '../shell/Sheet.tsx';
import { StepRow } from '../shell/StepRow.tsx';
import { useMedia } from '../shell/useMedia.ts';
import { LetterKeys, ViewMenu } from '../shell/ViewMenu.tsx';
import { count } from '../words.ts';
import { canShow, isAskedByAgent } from '../work.ts';
import { AwayBar, SendBackSheet } from './Away.tsx';
import { AtWork } from './AtWork.tsx';
import { type Said, SaidBar, saysMessage, WalkBar } from './Bar.tsx';
import { type Asking, ChangeSheet, useChanges } from './Comments.tsx';
import { DecisionsMap, DecisionsSheet } from './DecisionsSheet.tsx';
import { Desk } from './Desk.tsx';
import { HeadsUp, HeadsUpRow } from './HeadsUp.tsx';
import { InShort } from './InShort.tsx';
import { thingsToKnow } from './know.ts';
import { ModelProblems } from './Models.tsx';
import { DeskMore, More } from './More.tsx';
import { OverLimitBar, useOverLimit } from './OverLimit.tsx';
import { StepsSheet } from './Path.tsx';
import { AnswerBar, ElsewhereNote, MessageWords, Question, useAnswer } from './Question.tsx';
import { Again, AgainRow, TimesLine } from './Since.tsx';
import { Remarks, RemarksBar } from './Remarks.tsx';
import { RemoveTask } from './RemoveTask.tsx';
import { Rounds } from './Rounds.tsx';
import { Decided, Stands } from './Standing.tsx';
import { standingOf } from './standing.ts';
import { HintSheet, RetryBar, Stopped, useRetry } from './Stopped.tsx';
import { stateOf } from './story.ts';
import { StopView } from './Stops.tsx';
import { TokensRow, TokensSheet } from './Tokens.tsx';
import { SwarmAgents, SwarmSwitch } from './Swarm.tsx';
import { useModelChoices } from './useModelChoices.ts';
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
  sessions: SessionLine[] | null;
  /** Why some of them can be missing. */
  missing: string[];
  /** The address asks for its parts. */
  inParts: boolean;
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

/** The parts have an address, so Back closes them. A page that opened with them has nothing to go back to. */
function useParts(task: number, isOpen: boolean) {
  const cameWith = useRef(isOpen);
  const close = () => {
    if (cameWith.current) location.replace(`#/task/${task}`);
    else history.back();
    cameWith.current = false;
  };
  // A tab adds no step to the history, so there is nothing to go back to either.
  const onOpen = (open: boolean) => {
    cameWith.current = open;
    location.replace(open ? partsAddress(task) : `#/task/${task}`);
  };
  return { isOpen, onOpen, close };
}

type Open = 'steps' | 'tokens' | 'decisions' | 'known' | 'again' | 'hint' | 'back' | Asking | null;

/** One task. While it is your turn it is a walk from stop to stop, and else it says how it stands. */
function Task({ review, problem, next, tasks, chat, sessions, missing, inParts, reload }: Around & { review: Review; problem: string | null; reload: () => Promise<void> }) {
  const desk = useMedia('(min-width: 1024px)');
  const changes = useChanges(review);
  const walk = useWalk(review, changes.length > 0);
  const sending = useSending(reload);
  const choices = useModelChoices(review.id, reload);
  const [looks, setLooks] = useState<Record<string, number>>({});
  const [open, setOpen] = useState<Open>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const [told, setTold] = useState('');
  const answer = useAnswer(review, sending, () => setSaid(review.asker ? { text: `Saved. ${review.asker} gets your answer.`, yes: false } : { text: 'Saved.', yes: false, isAnswer: true }));
  const retry = useRetry(review, sending, (now) => {
    setSaid(now);
    setOpen(null);
  });
  const over = useOverLimit(review, sending, setSaid);
  const { stops } = walk;
  // There is something to look at while it is your turn, and after the end.
  const stop = review.yourTurn || (!review.open && review.run !== null) ? walk.stop : undefined;
  // Its agent can ask something that the task itself doesn't know about.
  const asker = review.open && review.alert === 'grey' && chat?.state === 'waiting' ? chat : null;
  // For a chat outside Orca the button gives the command that opens it.
  const hasTerminal = !isAskedByAgent(review) && (review.asksInTerminal || (review.open && !!chat && (chat.open || !canShow(chat.where))));
  const known = review.yourTurn ? thingsToKnow(review) : [];
  const now = Math.max(0, review.steps.findIndex(({ state }) => state === 'now'));
  const props = { review, walk, sending, changes, known, looks, onAsk: setOpen, onLook: (decision: string, at: number) => setLooks((last) => ({ ...last, [decision]: at })) };
  const close = () => setOpen(null);
  const isStop = stop?.shows === 'decision' || stop?.shows === 'together';
  const steps = <StepRow task={asker ? { ...review, alert: 'amber', asks: true } : review} says={asker ? 'Waits for you' : stateOf(review, now, Date.now()).text} onOpen={() => setOpen('steps')} />;
  // The decision itself says what you asked, when that was all of it.
  const isSaid = stop?.shows === 'decision' && review.since?.asked.length === 1 && review.since.asked[0]!.decision === stop.decision;
  const again = review.since && isStop && !isSaid && <AgainRow review={review} since={review.since} onOpen={() => setOpen('again')} />;
  const decided = !stop && review.decisions.length > 0 && <Decided review={review} titled={!desk} />;
  const rounds = review.rounds && <Rounds rounds={review.rounds} now={review.round?.number ?? null} />;
  const more = { review, sending, reload, onAsk: setOpen };
  const parts = useParts(review.id, inParts);
  const isUnderWay = !review.yourTurn && !review.question && !review.canRetry && !review.remarks;
  const showsWork = (review.state === 'running' || !!review.agents?.atWork) && !review.question;
  // Before and after the work, the steps have it.
  const isAtSwarm = review.swarm !== null && review.loop[now]?.id === review.swarm.step && !review.yourTurn && review.open;
  // What you said has the last place in the bar. Where a button needs it, the page itself says what became of your answer.
  const showsSaid = !review.isAway && !review.question && !review.canRetry && !review.remarks && !(review.yourTurn && stop);
  // Until something is handed over or checked, all four lines would say so.
  const hasNews = review.inShort.done.by !== null || review.inShort.checked.went !== null;
  const inBrief = <div className="space-y-2 empty:hidden">{(!showsWork || hasNews) && <InShort review={review} />}{!showsWork && review.parts.length > 0 && <PartsRow review={review} sessions={sessions} />}</div>;
  useReviewKeys(desk && stop && !inParts ? (key) => (key === 'j' ? walk.goOn() : key === 'k' ? walk.goBack() : undefined) : null);

  const first = (
    <>
      <p role="status" className="sr-only">{told}</p>
      {problem && <p role="alert" className="text-red">{problem}</p>}
      {open !== 'steps' && <ModelProblems review={review} choices={choices} />}
      {answer.isElsewhere && !review.question && <ElsewhereNote />}
      {review.question && <Question key={`${review.questionNumber}.${review.question}`} review={review} question={review.question} answer={answer} hasTerminal={hasTerminal} />}
      {!review.yourTurn && !review.question && <Stands review={review} standing={standingOf(review, !!asker, Date.now())} tasks={tasks} asker={asker} hasTerminal={hasTerminal} />}
      {/* Right after what you said the bar says it, when it can. A message that arrived needs no line. */}
      {review.message && review.message.state !== 'read' && !review.question && !(said && showsSaid && saysMessage(review, said)) && <p role="status" className="break-words text-soft"><MessageWords message={review.message} /></p>}
      {isAtSwarm && <SwarmAgents review={review} sessions={sessions} />}
      {showsWork && <AtWork review={review} tasks={tasks} sessions={sessions} missing={missing} asks={!!asker} />}
      {!review.question && <SwarmSwitch review={review} reload={reload} />}
      {review.remarks && <Remarks remarks={review.remarks} />}
      {!desk && isUnderWay && inBrief}
      {review.canRetry && <Stopped review={review} retry={retry} sending={sending} reload={reload} over={over} />}
      {stop && <StopView key={stop.key} {...props} stop={stop} />}
      {!desk && decided}
      {!review.decisions.length && <p className="text-soft">No decisions were written down for this task.{review.files.length > 0 && ' Look at the code.'}</p>}
      {!review.yourTurn && walk.next && stop && <Button size="lg" variant="outline" className="w-full" onClick={() => walk.go(stops[(stops.indexOf(stop) + 1) % stops.length]!)}>Next decision</Button>}
    </>
  );
  const bar = review.question ? <AnswerBar question={review.question} answer={answer} sending={sending} />
    : review.overLimit ? <OverLimitBar over={over} sending={sending} />
    : review.canRetry ? <RetryBar retry={retry} sending={sending} onHint={() => setOpen('hint')} />
      : review.remarks ? <RemarksBar key={review.remarks.run} review={review} remarks={review.remarks} sending={sending} onSaid={setSaid} />
      : review.yourTurn && stop ? <WalkBar {...props} stop={stop} reload={reload} onSaid={setSaid} tell={setTold} />
        : showsSaid && said ? <SaidBar review={review} said={said} next={next} />
          : review.isAway && <AwayBar onBack={() => setOpen('back')} />;
  const inContest = review.contest && (
    <p className="text-small text-soft">
      Attempt {review.contest.letter} of {review.contest.of}. <a href={`#/contest/${review.contest.id}`} className="rounded-sm underline underline-offset-4 hover:text-text focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">See all attempts side by side</a>
    </p>
  );
  const goesTo = review.open && review.mergesInto && <p className="text-small break-words text-soft">Merges into {review.mergesInto}</p>;
  const tokens = review.tokens && <TokensRow tokens={review.tokens} onOpen={() => setOpen('tokens')} />;
  const sheets = (
    <>
      {open === 'tokens' && review.tokens && <TokensSheet review={review} tokens={review.tokens} onClose={close} />}
      {open === 'steps' && <StepsSheet review={review} choices={choices} onClose={close} />}
      {open === 'decisions' && <DecisionsSheet review={review} walk={walk} changes={changes.length} onClose={close} />}
      {open === 'back' && review.isAway && <SendBackSheet retry={retry} sending={sending} onClose={close} />}
      {open === 'hint' && <HintSheet retry={retry} onClose={close} />}
      {open === 'again' && review.since && <Sheet title={review.since.approved ? 'New code since your yes' : 'What you asked for'} onClose={close}><Again review={review} since={review.since} /></Sheet>}
      {open === 'known' && <Sheet title={`${count(known.length, 'thing')} to know before your yes`} onClose={close}><HeadsUp review={review} known={known} sending={sending} onAsk={setOpen} /></Sheet>}
      {typeof open === 'object' && open && <ChangeSheet review={review} asking={open} reload={reload} onClose={close} />}
    </>
  );
  const at = stop && stops.length > 1 ? `${stops.indexOf(stop) + 1} of ${stops.length}` : '';

  if (desk) {
    return (
      <>
        <HeaderTools><ViewMenu><LetterKeys keys="J K W" /></ViewMenu></HeaderTools>
        <Desk
          review={review}
          name={!review.question && (stop || review.canRetry) ? 'Proof' : 'Now'}
          stop={stop?.key ?? ''}
          first={first}
          more={<DeskMore {...more} />}
          bar={bar}
          parts={{ ...parts, view: <PartsView review={review} sessions={sessions} /> }}
          aside={(
            <>
              <div className="space-y-1">
                <h1 className="line-clamp-3 text-title break-words" title={review.title}>{review.title}</h1>
                <p className="flex justify-between gap-3 text-small text-soft"><span className="truncate">{review.project}, task {review.id}</span>{at && <span className="shrink-0 tabular-nums"><span className="sr-only">Stop </span>{at}</span>}</p>
                {inContest}
                {goesTo}
                {steps}
                {rounds}
                {again}
                {known.length > 0 && stop?.shows !== 'all' && <HeadsUpRow known={known} onOpen={() => setOpen('known')} />}
              </div>
              {stop ? <DecisionsMap review={review} walk={walk} changes={changes.length} /> : decided}
              <InShort review={review} brief />
              {!review.open && <TimesLine times={review.times} open={false} />}
              {tokens}
              {!review.open && <RemoveTask id={review.id} />}
            </>
          )}
        />
        {sheets}
      </>
    );
  }
  return (
    <>
      <main className={COLUMN}>
        <div className="sticky top-0 z-10 -mx-4 flex h-12 items-center gap-2 bg-page px-4 sm:static">
          <Back />
          <p className="min-w-0 flex-1 truncate text-center text-small text-soft">{review.project}, task {review.id}</p>
          {at
            ? <Button variant="ghost" className={`-mr-3 h-11 gap-1 px-3 tabular-nums ${TOP_BUTTON}`} aria-label={`Stop ${at}. Show all decisions`} onClick={() => setOpen('decisions')}>{at}<ChevronDown aria-hidden /></Button>
            : <span aria-hidden className="w-16" />}
        </div>
        <h1 className="line-clamp-2 pt-1 text-title break-words" title={review.title}>{review.title}</h1>
        {inContest}
        <div className="pt-1">{steps}</div>
        {rounds}
        {known.length > 0 && stop?.shows !== 'all' && <HeadsUpRow known={known} onOpen={() => setOpen('known')} />}
        {again}
        <div className="space-y-6 pt-3">
          {first}
          {!isUnderWay && inBrief}
          <More {...more} />
          <div className="space-y-2 empty:hidden">
            {goesTo}
            {!review.open && <TimesLine times={review.times} open={false} />}
            {tokens}
            {!review.open && <RemoveTask id={review.id} />}
          </div>
        </div>
      </main>
      {bar}
      {sheets}
      {inParts && <Sheet title="Parts" wide onClose={parts.close}><div className="-mx-4 -mt-2 -mb-[calc(1rem+env(safe-area-inset-bottom))]"><PartsView review={review} sessions={sessions} inSheet /></div></Sheet>}
    </>
  );
}

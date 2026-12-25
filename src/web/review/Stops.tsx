import { CircleCheck, CircleDashed, Eye, GitMerge, OctagonAlert } from 'lucide-react';
import { type ReactNode, type Ref, useLayoutEffect, useRef, useState } from 'react';
import type { Verdict } from '../../core/proof.ts';
import { Button } from '@/components/ui/button.tsx';
import { type Review, send } from '../api.ts';
import { BLOCK } from '../shell/Blocks.tsx';
import { iconOf } from '../shell/LoopShape.tsx';
import { Arrow } from '../shell/StepRow.tsx';
import { count, isProven, lacksProof, splitDecision, timeOf } from '../words.ts';
import { type Asking, type Change, ChangeList, Comments } from './Comments.tsx';
import { HeadsUp } from './HeadsUp.tsx';
import { type Known, troubleIn } from './know.ts';
import { type Judged, Proof, savePick, versionsOf } from './Proof.tsx';
import type { Stop } from './stops.ts';
import type { Sending } from './useSending.ts';
import type { Walk } from './useWalk.ts';
import { VerdictText } from './Verdict.tsx';

/** What every stop needs of the page around it. */
export type StopProps = {
  review: Review;
  walk: Walk;
  sending: Sending;
  changes: Change[];
  known: Known[];
  /** The version that shows, for each decision with designs. */
  looks: Record<string, number>;
  onLook: (decision: string, at: number) => void;
  onAsk: (asking: Asking) => void;
};

/** Which version shows: the one you tapped, else your pick, else the first. */
export function lookAt(review: Review, judged: Judged, looks: StopProps['looks']): number {
  const versions = versionsOf(review, judged);
  return looks[judged.decision.id] ?? Math.max(0, versions?.looks.findIndex(({ key }) => key === versions.picked) ?? 0);
}

/** What stands on the screen at one stop. */
export function StopView({ stop, ...props }: StopProps & { stop: Stop }) {
  const { review, walk } = props;
  const judgedOf = (id: string) => review.decisions.find(({ decision }) => decision.id === id)!;
  const last = stop.yes && walk.stops.at(-1) === stop && stop.shows !== 'all' && <Yes {...props} stop={stop} />;
  return (
    <section data-stop={stop.key} aria-label="This stop" className="row-in space-y-4">
      {stop.shows === 'decision' && <Decision {...props} judged={judgedOf(stop.decision)} />}
      {stop.shows === 'together' && <Together {...props} all={stop.decisions.map(judgedOf)} same={stop.same} />}
      {stop.shows === 'part' && <HighRisk {...props} part={review.parts.find(({ id }) => id === stop.part)!} />}
      {stop.shows === 'all' && <><Heading ref={walk.heading} text={props.changes.length ? `${count(props.changes.length, 'change')} to send` : 'Your yes'} /><Yes {...props} stop={stop} /></>}
      {last}
    </section>
  );
}

/** At most three lines, so the proof starts high. A longer one opens when you tap it. */
function Heading({ text, ref }: { text: string; ref: Ref<HTMLHeadingElement> }) {
  const own = useRef<HTMLSpanElement>(null);
  const [long, setLong] = useState(false);
  const [all, setAll] = useState(false);
  useLayoutEffect(() => setLong(own.current!.scrollHeight > own.current!.clientHeight + 2), [text]);
  const words = <span ref={own} className={`break-words ${all ? '' : 'line-clamp-3'}`}>{text}</span>;
  return (
    <h2 ref={ref} tabIndex={-1} className="text-lead outline-none">
      {long && !all ? <button type="button" aria-expanded={false} onClick={() => setAll(true)} className="w-full cursor-pointer rounded-md text-left focus-visible:outline-2 focus-visible:outline-ring">{words}<span className="sr-only">. Show all</span></button> : words}
    </h2>
  );
}

type OneProof = Pick<StopProps, 'review' | 'sending' | 'looks' | 'onLook' | 'onAsk'> & { judged: Judged; aside?: ReactNode; within?: boolean };
/** The proof of one decision, with a way to choose between its versions. */
const ProofOf = ({ review, sending, looks, onLook, onAsk, judged, ...rest }: OneProof) => (
  <Proof
    {...rest} review={review} judged={judged} sending={sending}
    at={lookAt(review, judged, looks)} onLook={(index) => onLook(judged.decision.id, index)}
    onPick={(pick, label) => void sending.run(() => savePick(review, judged, pick)).then((went) => went && label && onAsk({ about: [judged.decision.id], label }))}
  />
);

function Decision({ judged, ...props }: StopProps & { judged: Judged }) {
  const { review, walk, sending, onAsk } = props;
  const { id, text, at } = judged.decision;
  const { title, details } = splitDecision(text);
  const when = at === undefined ? '' : timeOf(at);
  return (
    <>
      <Heading ref={walk.heading} text={title} />
      <ProofOf
        {...props} judged={judged}
        aside={review.yourTurn && <Button variant="ghost" className="-mr-2 px-2 text-soft" onClick={() => onAsk({ about: [id] })}>Ask for a change</Button>}
      />
      <Comments review={review} about={id} sending={sending} />
      {details && <p className="break-words whitespace-pre-line text-soft">{details}</p>}
      {when && <p className="text-small text-dim">Decided {when.includes(',') ? 'on' : 'at'} {when}</p>}
    </>
  );
}

const FOLDED = 5;

/** Decisions that one look is enough for: tests prove them, or you saw exactly this before. */
function Together({ all, same, ...props }: StopProps & { all: Judged[]; same: boolean }) {
  const { review, walk, sending } = props;
  const [whole, setWhole] = useState(false);
  const more = whole ? 0 : all.length - FOLDED;
  return (
    <>
      <Heading ref={walk.heading} text={`${count(all.length, 'decision')}, ${same ? 'same as you saw' : 'all proven by tests'}`} />
      <ul data-proof className="space-y-2">
        {(more > 0 ? all.slice(0, FOLDED) : all).map((judged) => {
          const { id, text } = judged.decision;
          const tests = judged.shows.filter(({ kind }) => kind === 'test').length;
          const Icon = MARK[judged.verdict];
          return (
            <li key={id} className="rounded-lg bg-raised">
              <details>
                <summary className="flex list-none gap-3 rounded-lg px-4 py-3 [&::-webkit-details-marker]:hidden">
                  <Icon aria-hidden className="mt-0.5 size-5 shrink-0 text-soft" />
                  <span className="min-w-0 flex-1"><span className="line-clamp-2 break-words">{splitDecision(text).title}</span><span className="block text-small text-soft">{isProven(judged) ? `${count(tests, 'test')} passed` : <VerdictText {...judged} calm={!lacksProof(judged)} />}</span></span>
                </summary>
                <div className="px-4 pb-4"><ProofOf {...props} judged={judged} within /></div>
              </details>
              <div className="px-4 pb-3 empty:hidden"><Comments review={review} about={id} sending={sending} /></div>
            </li>
          );
        })}
      </ul>
      {more > 0 && <Button variant="ghost" className="-ml-4 h-11 text-soft" onClick={() => setWhole(true)}>Show {more} more</Button>}
    </>
  );
}

const MARK: Record<Verdict, typeof Eye> = { proven: CircleCheck, 'yours to judge': Eye, 'claim only': CircleDashed, 'check failed': OctagonAlert };

/** A yes of its own, with the proof of what the part makes true. */
function HighRisk({ part, ...props }: StopProps & { part: Review['parts'][number] }) {
  const { review, walk, sending } = props;
  const own = review.decisions.filter(({ decision }) => part.decisions?.includes(decision.id));
  return (
    <>
      <div>
        <p className="text-label font-bold text-amber">High risk{part.changesDatabase && ', changes the database'}</p>
        <Heading ref={walk.heading} text={part.name} />
      </div>
      {own.length ? (
        <ul data-proof className="space-y-3">
          {own.map((judged) => (
            <li key={judged.decision.id} className="space-y-3 rounded-lg bg-raised p-4">
              <h3 className="line-clamp-3 font-medium break-words">{splitDecision(judged.decision.text).title}</h3>
              <ProofOf {...props} judged={judged} within />
              <Comments review={review} about={judged.decision.id} sending={sending} />
            </li>
          ))}
        </ul>
      ) : <AllOf review={review} walk={walk} />}
    </>
  );
}

/** An older part does not say which decisions are its own, so this shows all of them and says so. */
function AllOf({ review, walk }: Pick<StopProps, 'review' | 'walk'>) {
  return (
    <>
      <ul data-proof className="space-y-2">
        {review.decisions.map((judged) => {
          const { decision, shows, verdict } = judged;
          const picture = shows.flatMap(({ pictures }) => pictures)[0];
          const Icon = MARK[verdict];
          const stop = walk.stops.find((one) => (one.shows === 'decision' ? one.decision === decision.id : one.shows === 'together' && one.decisions.includes(decision.id)));
          return (
            <li key={decision.id}>
              <button type="button" onClick={() => stop && walk.go(stop)} className="flex w-full cursor-pointer items-center gap-3 rounded-lg bg-raised p-3 text-left hover:bg-lift focus-visible:outline-2 focus-visible:outline-ring">
                <span className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-md bg-well text-soft">
                  {picture ? <img src={picture.src} alt="" className="size-full object-cover object-left-top brightness-85" /> : <Icon aria-hidden className="size-5" />}
                </span>
                <span className="min-w-0 flex-1"><span className="line-clamp-2 break-words">{splitDecision(decision.text).title}</span><span className="block text-small"><VerdictText {...judged} calm={isProven(judged)} /></span></span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="text-small text-soft">lgtm does not know which of these belong to this part.</p>
    </>
  );
}

/** What your yes covers and starts. While a change is not sent, that takes its place, because both can't go together. */
function Yes({ review, changes, sending, known, onAsk, stop }: StopProps & { stop: Stop }) {
  if (changes.length) {
    return (
      <>
        {stop.shows !== 'all' && <h3 className="pt-2 text-label font-bold">{count(changes.length, 'change')} to send</h3>}
        <ChangeList review={review} changes={changes} sending={sending} />
        <p className="text-small text-soft">Send {changes.length === 1 ? 'it, or remove it' : 'them, or remove them'} to approve.</p>
      </>
    );
  }
  const { since } = review;
  const covers = review.parts.filter(({ id }) => stop.yes!.includes(id)).map(({ name }) => name);
  const unproven = review.decisions.filter(lacksProof).length;
  return (
    <div className="space-y-4">
      {since?.approved && since.files.length > 0 && <p>The code changed after your yes, so it needs your yes again.</p>}
      <After review={review} />
      {stop.shows === 'all' && <div><p className="text-small text-soft">It covers</p><p className="break-words">{covers.join(', ') || 'The whole task'}</p></div>}
      {stop.shows === 'all' && <HeadsUp review={review} known={known} sending={sending} onAsk={onAsk} without={troubleIn(known)} />}
      {unproven > 0 && <p className="text-amber">No proof for {count(unproven, 'decision')}. Your yes is saved as "approved without evidence".</p>}
    </div>
  );
}

/** What starts with the last yes, step by step. */
function After({ review: { loop, steps, mergedByLgtm } }: { review: Review }) {
  const at = steps.findIndex(({ state }) => state === 'now');
  const left = loop.slice(at + 1).map(({ id, name, who, does }) => ({ id, name, Icon: does === 'merge' ? GitMerge : iconOf(who) }));
  if (mergedByLgtm && !loop.some(({ does }) => does === 'merge')) left.push({ id: 'merge', name: 'Merge', Icon: GitMerge });
  const block = (Icon: typeof Eye, name: ReactNode, look: string) => <span className={`${BLOCK} ${look} flex h-9 items-center gap-2 px-2.5 text-label`}><Icon aria-hidden className="size-4 shrink-0" />{name}</span>;
  return (
    <div className="space-y-3">
      {left.length > 0 && (
        <ol aria-label="After your yes" className="flex flex-wrap items-center gap-y-3">
          <li>{block(iconOf('you'), 'Your yes', 'border-2 border-amber')}</li>
          {left.map(({ id, name, Icon }) => <li key={id} className="flex items-center gap-1 pl-1"><Arrow width={18} />{block(Icon, name, 'border-dashed border-input text-soft')}</li>)}
        </ol>
      )}
      <p className="text-small text-soft">{mergedByLgtm ? 'lgtm merges on this computer when all of it passes. It never pushes.' : 'You merge it yourself.'}</p>
    </div>
  );
}

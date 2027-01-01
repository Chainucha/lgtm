import type { ReactNode } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Button } from '@/components/ui/button.tsx';
import { wordsFor } from '../../core/landing.ts';
import { isAgent } from '../../core/loop.ts';
import { type Review, send, type TaskLine } from '../api.ts';
import { addressOf, contestIn } from '../work.ts';
import { sendChanges } from './Comments.tsx';
import { saveAsk } from './HeadsUp.tsx';
import { troubleIn } from './know.ts';
import { type Look, pickText } from './look.ts';
import { type Judged, savePick, versionsOf } from './Proof.tsx';
import { MessageWords } from './Question.tsx';
import { decisionsIn, type Stop, yesesOf } from './stops.ts';
import { lookAt, type StopProps } from './Stops.tsx';

/** `yes` is false when you asked for changes. After an answer the bar follows how far the message about it gets. */
export type Said = { text: string; yes: boolean; isAnswer?: true };

/** The buttons at the thumb. It takes the place of the pages at the bottom. `wide` is for a page that is as wide as the contest. */
export function Bar({ problem = '', wide = false, children }: { problem?: string; wide?: boolean; children: ReactNode }) {
  return (
    <section aria-label="Your decision" data-bar="action" className="@container sticky bottom-0 z-20 shrink-0 border-t border-line bg-header pb-[env(safe-area-inset-bottom)]">
      <div className={`mx-auto px-4 py-2 @2xl:px-6 ${wide ? 'max-w-360' : 'max-w-180'}`}>
        {problem && <p role="alert" className="pb-2 break-words text-red">{problem}</p>}
        <div className="flex gap-3 @2xl:justify-end">{children}</div>
      </div>
    </section>
  );
}

/** Where the bar is narrow the buttons share the row, so the right one stays in its place from stop to stop. */
const PLAIN = 'px-3 @max-2xl:min-w-0 @max-2xl:px-2 @max-2xl:flex-1 @max-2xl:whitespace-normal';

type Props = StopProps & { stop: Stop; reload: () => Promise<void>; onSaid: (said: Said) => void; tell: (text: string) => void };

/** One stop has one thing to press. The last one has your yes, or sends what you want changed. */
export function WalkBar({ review, walk, stop, sending, changes, known, looks, onAsk, reload, onSaid, tell }: Props) {
  const { busy, problem, run } = sending;
  const { act } = walk;
  const judged = stop.shows === 'decision' ? review.decisions.find(({ decision }) => decision.id === stop.decision) : undefined;
  const versions = judged && versionsOf(review, judged);
  const shown = versions?.looks[lookAt(review, judged!, looks)];
  const mayUse = shown && versions.picked !== shown.key;
  const trouble = act?.does === 'approve' && act.last ? troubleIn(known) : undefined;
  const isMain = !mayUse && !trouble;

  const approve = (parts: string[], last: boolean) => walk.press(() => {
    walk.look();
    void run(async () => {
      await send('POST', `/api/tasks/${review.id}/approve`, { parts, version: review.version, commit: review.commit, goesAlong: review.goesAlong });
      if (last) onSaid({ text: saidYes(review), yes: true });
    }).then((went) => {
      if (!went) return;
      if (stop.shows === 'part') tell(`Approved: ${partOf(review, stop.part)}`);
      // Only when the page knows the yes, so the next stop never says that this one is still open.
      if (!last && walk.next) walk.go(walk.next);
    });
  });
  const sendAll = () => walk.press(() => {
    walk.look();
    const changer = review.loop.find(({ id }) => id === review.changeStep)!;
    void run(() => sendChanges(review, changes)).then((went) => went && onSaid({ text: `Saved. Your changes go to ${isAgent(changer) ? changer.who : 'your chat'}.`, yes: false }));
  });
  const use = (one: Judged, look: Look) => walk.press(() => {
    void run(() => savePick(review, one, pickText(look))).then((went) => went && onAsk({ about: [one.decision.id], label: `Anything to change in ${look.key}?` }));
  });

  function main() {
    switch (act?.does) {
      case undefined:
        return null;
      case 'send':
        return <ActButton key="send" size="lg" busy={busy} className={PLAIN} onClick={sendAll}>{changes.length === 1 ? 'Send this change' : `Send ${changes.length} changes`}</ActButton>;
      case 'look':
        return <Button key="next" size="lg" className={PLAIN} onClick={() => walk.press(() => walk.go(act.to))}>Look at {act.left} more first</Button>;
      case 'next':
        return <Button key="next" size="lg" variant={isMain ? 'default' : 'outline'} className={PLAIN} onClick={walk.goOn}>{act.to.shows === 'decision' ? 'Next decision' : 'Next'}</Button>;
      case 'approve': {
        const words = trouble ? 'Approve anyway' : !act.last ? 'Approve this part' : contestIn(review) ? `Pick attempt ${review.contest!.letter}` : wordsFor(review.landing).yes;
        const name = stop.shows === 'part' ? `${words}: ${partOf(review, stop.part)}` : undefined;
        return <ActButton key="approve" size="lg" busy={busy} aria-label={name} variant={trouble ? 'outline' : 'default'} className={trouble ? 'px-3' : PLAIN} onClick={() => approve(act.parts, act.last)}>{words}</ActButton>;
      }
    }
  }
  /** The choice of a version, what helps the merge, or a change. */
  function other() {
    if (mayUse) return <ActButton key="use" size="lg" variant={act?.does === 'approve' && !trouble ? 'outline' : 'default'} busy={busy} className={`${PLAIN} ${act?.does === 'approve' && !trouble ? '' : 'order-1'}`} onClick={() => use(judged!, shown)}>Use {shown.key}</ActButton>;
    if (trouble) return <ActButton key="trouble" size="lg" busy={busy} className={`${PLAIN} order-1`} onClick={() => walk.press(() => void run(trouble.ask ? () => saveAsk(review, trouble.ask!) : reload))}>{trouble.ask?.button ?? 'Look again'}</ActButton>;
    return !versions && <Button key="ask" size="lg" variant="outline" className={PLAIN} onClick={() => walk.press(() => onAsk({ about: aboutOf(review, stop) }))}>Ask for a change</Button>;
  }
  return <Bar problem={problem}>{other()}{main()}</Bar>;
}

const partOf = (review: Review, part: string) => yesesOf(review).find(({ id }) => id === part)?.name;

/** What a comment at this stop can be about. */
function aboutOf(review: Review, stop: Stop) {
  if (stop.shows === 'decision') return [stop.decision];
  const inPart = stop.shows === 'part' && (review.parts.find(({ id }) => id === stop.part)?.decisions ?? review.decisions.map(({ decision }) => decision.id));
  return [...(inPart || decisionsIn(stop)), null];
}

/** `said` is your answer in one sentence. */
export function saidYes({ steps, landing }: Review, said = 'Approved.'): string {
  const after = steps[steps.findIndex(({ state }) => state === 'now') + 1]?.name;
  return after ? `${said} ${after} is next.${landing ? ` ${wordsFor(landing).means}` : ''}` : `${said} Ready for you to merge.`;
}

/** The page may stay open while the work goes on, and then "Approved" alone is no longer true. */
function sinceThen({ steps, state, canRetry, landing, landed }: Review, { text, yes }: Said): string {
  if (!yes || canRetry) return text;
  if (state === 'done') return !landing ? text : landed ? wordsFor(landing).after : 'Approved. There was nothing left to merge.';
  const isBack = steps.find(({ who }) => who === 'you')?.state === 'next';
  return isBack ? `It did not pass, so it is back at ${steps.find((step) => step.state === 'now')?.name}. You check it once more when it is ready.` : text;
}

/** After your yes the bar says what comes next. After an answer or a change it says whether your chat was told. */
export const saysMessage = ({ message }: Review, { yes, isAnswer }: Said): boolean => !!message && (!!isAnswer || (!yes && message.state === 'problem'));

/** What you said, and the next thing that needs you. */
export const SaidBar = ({ review, said, next }: { review: Review; said: Said; next: TaskLine | null }) => (
  <section aria-label="What you said" data-bar="action" className="@container sticky bottom-0 z-20 shrink-0 border-t border-line bg-header pb-[env(safe-area-inset-bottom)]">
    <div className="mx-auto max-w-180 space-y-3 px-4 py-3 @2xl:px-6">
      <p role="status" className="break-words">{review.message && saysMessage(review, said) ? <MessageWords message={review.message} /> : sinceThen(review, said)}{!next && ' Nothing else needs you.'}</p>
      <Button asChild size="lg" className="w-full"><a href={next ? addressOf(next) : '#/'}><span className="truncate">{next ? `Next: ${next.title}` : 'Work'}</span></a></Button>
    </div>
  </section>
);

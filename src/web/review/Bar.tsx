import type { ReactNode } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Button } from '@/components/ui/button.tsx';
import { type Review, send, type TaskLine } from '../api.ts';
import { type Asking, type Change, sendChanges } from './Comments.tsx';
import { pickText } from './look.ts';
import { type Judged, savePick, versionsOf } from './Proof.tsx';
import { decisionsIn, isLastYes, type Stop } from './stops.ts';
import { lookAt, type StopProps } from './Stops.tsx';

/** `yes` is false when you asked for changes. */
export type Said = { text: string; yes: boolean };

/** The buttons at the thumb. It takes the place of the pages at the bottom. */
export function Bar({ problem = '', children }: { problem?: string; children: ReactNode }) {
  return (
    <section aria-label="Your decision" data-bar="action" className="sticky bottom-0 z-20 border-t border-line bg-header pb-[env(safe-area-inset-bottom)]">
      <div className="mx-auto max-w-180 px-4 py-2 sm:px-6">
        {problem && <p role="alert" className="pb-2 break-words text-red">{problem}</p>}
        <div className="flex gap-3 max-sm:*:min-w-0 max-sm:*:flex-1 sm:justify-end">{children}</div>
      </div>
    </section>
  );
}

const PLAIN = 'px-3 max-sm:whitespace-normal';
const nameOf = (stop: Stop) => (stop.shows === 'decision' ? 'Next decision' : 'Next');

type Props = Omit<StopProps, 'known' | 'onLook'> & { stop: Stop; onSaid: (said: Said) => void; tell: (text: string) => void };

/** One stop has one thing to press. The last one has your yes, or sends what you want changed. */
export function WalkBar({ review, walk, stop, sending, changes, looks, onAsk, onSaid, tell }: Props) {
  const { busy, problem, run } = sending;
  const { next, missed } = walk;
  const judged = stop.shows === 'decision' ? review.decisions.find(({ decision }) => decision.id === stop.decision) : undefined;
  const versions = judged && versionsOf(review, judged);
  const shown = versions?.looks[lookAt(review, judged!, looks)];
  const mayUse = shown && versions.picked !== shown.key;
  const goOn = () => walk.press(() => {
    walk.look();
    if (next) walk.go(next);
  });
  const use = (one: Judged) => walk.press(() => {
    void run(() => savePick(review, one, pickText(shown!))).then((went) => went && onAsk({ about: [one.decision.id], label: `Anything to change in ${shown!.key}?` }));
  });
  const ask = mayUse
    ? <ActButton key="use" size="lg" variant={stop.yes ? 'outline' : 'default'} busy={busy} className={`${PLAIN} ${stop.yes ? '' : 'order-1'}`} onClick={() => use(judged!)}>Use {shown.key}</ActButton>
    : !versions && <Button key="ask" size="lg" variant="outline" className={PLAIN} onClick={() => walk.press(() => onAsk({ about: aboutOf(review, stop) }))}>Ask for a change</Button>;
  return <Bar problem={problem}>{ask}{main()}</Bar>;

  function main() {
    const last = walk.stops.at(-1) === stop;
    if (stop.yes && changes.length && last) {
      const ask = () => walk.press(() => {
        walk.look();
        void run(() => sendChanges(review, changes)).then((went) => went && onSaid({ text: 'Sent. Your terminal makes the changes.', yes: false }));
      });
      return <ActButton size="lg" busy={busy} className={PLAIN} onClick={ask}>{changes.length === 1 ? 'Send this change' : `Send ${changes.length} changes`}</ActButton>;
    }
    if (stop.yes && missed) {
      const left = walk.stops.slice(0, walk.stops.indexOf(stop)).filter((one) => !walk.passed(one)).length;
      return <Button size="lg" className={PLAIN} onClick={() => walk.press(() => walk.go(missed))}>Look at {left} more first</Button>;
    }
    if (!stop.yes || changes.length || walk.passed(stop)) {
      return next && <Button size="lg" variant={mayUse ? 'outline' : 'default'} className={PLAIN} onClick={goOn}>{nameOf(next)}</Button>;
    }
    return <ActButton size="lg" busy={busy} className={PLAIN} onClick={() => approve(stop.yes!)}>{isLastYes(review.parts, stop.yes) ? (review.mergedByLgtm ? 'Approve and merge' : 'Approve') : 'Approve this part'}</ActButton>;
  }

  function approve(yes: string[]) {
    walk.press(() => {
      walk.look();
      const last = isLastYes(review.parts, yes);
      void run(async () => {
        await send('POST', `/api/tasks/${review.id}/approve`, { parts: yes, version: review.version, commit: review.commit });
        // Before the page shows the new state, so a second press finds the bar asleep.
        if (last) onSaid({ text: saidYes(review), yes: true });
        else if (next) walk.go(next);
        if (stop.shows === 'part') tell(`Approved: ${review.parts.find(({ id }) => id === stop.part)?.name}`);
      });
    });
  }
}

/** What a comment at this stop can be about. */
const aboutOf = (review: Review, stop: Stop) =>
  stop.shows === 'all' ? [null] : stop.shows === 'decision' ? [stop.decision] : [...(stop.shows === 'part' ? review.decisions.map(({ decision }) => decision.id) : decisionsIn(stop)), null];

function saidYes({ steps, mergedByLgtm }: Review): string {
  const after = steps[steps.findIndex(({ state }) => state === 'now') + 1]?.name;
  return after ? `Approved. ${after} is next.${mergedByLgtm ? ' lgtm merges it when everything passes.' : ''}` : 'Approved. Ready for you to merge.';
}

/** The page may stay open while the work goes on, and then "Approved" alone is no longer true. */
function sinceThen({ steps, state, canRetry, mergedByLgtm }: Review, { text, yes }: Said): string {
  if (!yes || canRetry) return text;
  if (state === 'done') return mergedByLgtm ? 'Approved. Everything passed, and it is merged.' : text;
  const isBack = steps.find(({ who }) => who === 'you')?.state === 'next';
  return isBack ? `It did not pass, so it is back at ${steps.find((step) => step.state === 'now')?.name}. You check it once more when it is ready.` : text;
}

/** What you said, and the next thing that needs you. */
export const SaidBar = ({ review, said, next }: { review: Review; said: Said; next: TaskLine | null }) => (
  <section aria-label="What you said" data-bar="action" className="sticky bottom-0 z-20 border-t border-line bg-header pb-[env(safe-area-inset-bottom)]">
    <div className="mx-auto max-w-180 space-y-3 px-4 py-3 sm:px-6">
      <p role="status" className="break-words">{sinceThen(review, said)}{!next && ' Nothing else needs you.'}</p>
      <Button asChild size="lg" className="w-full"><a href={next ? `#/task/${next.id}` : '#/'}><span className="truncate">{next ? `Next: ${next.title}` : 'Work'}</span></a></Button>
    </div>
  </section>
);

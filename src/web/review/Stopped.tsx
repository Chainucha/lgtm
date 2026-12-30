import { ActButton } from '@/components/ActButton.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { isHere, type Review, send, useKept } from '../api.ts';
import { Sheet } from '../shell/Sheet.tsx';
import { ShowTaskTerminal } from '../ShowTerminal.tsx';
import { Advice } from './Advice.tsx';
import { Bar, type Said } from './Bar.tsx';
import { Checks } from './Checks.tsx';
import { OverLimit, type useOverLimit } from './OverLimit.tsx';
import type { Sending } from './useSending.ts';

export type Retry = { hint: string; setHint: (hint: string) => void; advice: string; again: (advised: boolean) => void; to: string };

/** Another try of a stopped task. What you or the adviser say makes it begin where the work can change. */
export function useRetry(review: Review, { run }: Sending, onSaid: (said: Said) => void): Retry {
  const [hint, setHint] = useKept(`reason.${review.id}`, '');
  const { loop, retryStep, changeStep } = review;
  const advice = review.advice?.kind === 'given' ? review.advice.text : '';
  const toStep = (says: boolean) => loop.find(({ id }) => id === (says ? changeStep : retryStep))?.name ?? '';
  return {
    hint, setHint, advice, to: toStep(review.isAway || !!(advice || hint.trim())),
    again: (advised) => {
      const why = [advised && `Follow the adviser. ${advice}`, hint.trim()].filter(Boolean).join('\n');
      void run(async () => {
        await send('POST', `/api/tasks/${review.id}/retry`, { why });
        setHint('');
        onSaid({ text: review.isAway ? `Sent back to ${toStep(true)}.` : `It tries again, from ${toStep(!!why)}.`, yes: false });
      });
    },
  };
}

type Props = { review: Review; retry: Retry; sending: Sending; reload: () => Promise<void>; over: ReturnType<typeof useOverLimit> };

/** What failed is the proof here. Then what could help. */
export function Stopped({ review, retry: { hint, setHint, advice, again, to }, sending, reload, over }: Props) {
  const failed = review.checks.filter(({ ok }) => !ok);
  // Nobody judged the work, so advice and a hint would answer nothing. What failed before the limit still shows.
  if (review.overLimit) return <div className="space-y-6"><OverLimit over={over} sending={sending} />{failed.length > 0 && <Checks review={review} checks={failed} first />}</div>;
  return (
    <div className="space-y-6">
      {failed.length > 0 && <Checks review={review} checks={failed} first />}
      <Advice review={review} reload={reload} />
      {advice && <ActButton variant="ghost" busy={sending.busy} className="-mt-4 -ml-4 text-soft" onClick={() => again(false)}>Try again without it</ActButton>}
      {hint.trim() && (
        <div className="flex items-start gap-2 rounded-lg bg-raised px-4 py-3">
          <div className="min-w-0 flex-1"><p className="text-small text-soft">Your hint</p><p className="break-words whitespace-pre-wrap">{hint}</p></div>
          <Button variant="ghost" size="sm" className="-mr-2" onClick={() => setHint('')}>Remove</Button>
        </div>
      )}
      <p className="text-soft">Try again goes back to {to}.</p>
      {isHere() && <ShowTaskTerminal task={review.id} variant="ghost" className="-ml-3 text-soft" />}
    </div>
  );
}

export const RetryBar = ({ retry: { hint, advice, again }, sending: { busy, problem }, onHint }: { retry: Retry; sending: Sending; onHint: () => void }) => (
  <Bar problem={problem}>
    <Button size="lg" variant="outline" className="px-3" onClick={onHint}>{hint.trim() ? 'Change the hint' : 'Add a hint'}</Button>
    <ActButton size="lg" busy={busy} className="px-3 @max-2xl:min-w-0 @max-2xl:flex-1" onClick={() => again(!!advice)}>{advice ? 'Try again with advice' : 'Try again'}</ActButton>
  </Bar>
);

/** What you type is kept, also when you close this. */
export const HintSheet = ({ retry: { hint, setHint }, onClose }: { retry: Retry; onClose: () => void }) => (
  <Sheet title="What should be different this time?" onClose={onClose}>
    <div className="space-y-3">
      <Textarea data-first autoFocus aria-label="What should be different this time?" rows={3} value={hint} onChange={(event) => setHint(event.target.value)} className="min-h-24" />
      <Button size="lg" className="max-sm:w-full" onClick={onClose}>Done</Button>
    </div>
  </Sheet>
);

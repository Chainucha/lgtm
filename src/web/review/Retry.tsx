import { useId } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { type Review, send, useKept } from '../api.ts';
import { Bar } from './Bar.tsx';
import type { Sending } from './useSending.ts';

const useReason = (review: Review) => useKept(`reason.${review.id}`, '');

/** Where another try begins, and what should be different this time. */
export function RetryNote({ review }: { review: Review }) {
  const [reason, setReason] = useReason(review);
  const field = useId();
  const { loop, retryStep, changeStep, steps } = review;
  const at = loop.findIndex(({ id }) => id === (reason.trim() ? changeStep : retryStep));
  const again = steps[at]?.state === 'past' ? loop[at] : undefined;
  return (
    <section aria-label="Another try" className="space-y-3">
      <p>{again ? `Try again goes back to ${again.name}.` : 'Try again starts this step over.'}</p>
      {review.terminalClosed && <p className="text-soft">The terminal of this task is closed. Open Claude in the project and tell it to run <code className="font-mono text-text">lgtm retry {review.id}</code></p>}
      <div className="space-y-1">
        <label htmlFor={field} className="block text-soft">What should be different this time? You can leave this empty.</label>
        <Textarea id={field} value={reason} onChange={(event) => setReason(event.target.value)} />
      </div>
    </section>
  );
}

export function RetryBar({ review, sending: { busy, problem, run } }: { review: Review; sending: Sending }) {
  const [reason, setReason] = useReason(review);
  const advice = review.advice?.kind === 'given' ? review.advice.text : '';
  const tryAgain = async (advised: string) => {
    if (await run(() => send('POST', `/api/tasks/${review.id}/retry`, { why: [advised, reason.trim()].filter(Boolean).join('\n') }))) setReason('');
  };
  return (
    <Bar problem={problem}>
      <ActButton size="lg" busy={busy} variant={advice ? 'outline' : 'default'} className="px-3 max-sm:flex-1" onClick={() => void tryAgain('')}>{advice ? 'Without advice' : 'Try again'}</ActButton>
      {advice && <ActButton size="lg" busy={busy} className="px-3 max-sm:flex-1" onClick={() => void tryAgain(`Follow the adviser. ${advice}`)}>Try again with it</ActButton>}
    </Bar>
  );
}

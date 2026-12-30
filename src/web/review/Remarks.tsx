import { useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { wordsFor } from '../../core/landing.ts';
import { type Review, send } from '../api.ts';
import { Bar, type Said, saidYes } from './Bar.tsx';
import type { Sending } from './useSending.ts';
import { STILL_MS } from './useWalk.ts';

type Found = NonNullable<Review['remarks']>;

/** What an agent found after your yes, before the task goes on. It is the agent's word and no proof. */
export const Remarks = ({ remarks: { list, back } }: { remarks: Found }) => (
  <section aria-label="What to fix first" className="space-y-3">
    <ul className="space-y-2">
      {list.map((text, i) => <li key={i} className="rounded-lg bg-raised px-4 py-3 break-words whitespace-pre-wrap">{text}</li>)}
    </ul>
    <p className="text-soft">To fix it, the task goes back to {back}. You check the result once more.</p>
  </section>
);

type Props = { review: Review; remarks: Found; sending: Sending; onSaid: (said: Said) => void };

/** It can come while you are about to press something else, so a press in its first moment counts for nothing. */
export function RemarksBar({ review, remarks: { run, list, back }, sending: { busy, problem, run: work }, onSaid }: Props) {
  const [cameAt] = useState(() => performance.now());
  const choose = (fix: boolean) => {
    if (performance.now() - cameAt < STILL_MS) return;
    void work(() => send('POST', `/api/tasks/${review.id}/remarks`, { run, fix })).then((went) => went && onSaid(
      fix ? { text: `Saved. It is back at ${back}, and you check the result once more.`, yes: false } : { text: saidYes(review, 'You left it as it is.'), yes: true },
    ));
  };
  const look = 'px-3 @max-2xl:min-w-0 @max-2xl:flex-1';
  return (
    <Bar problem={problem}>
      <ActButton size="lg" variant="outline" busy={busy} className={look} onClick={() => choose(false)}>{wordsFor(review.landing).anyway}</ActButton>
      <ActButton size="lg" busy={busy} className={look} onClick={() => choose(true)}>{list.length === 1 ? 'Fix this first' : 'Fix these first'}</ActButton>
    </Bar>
  );
}

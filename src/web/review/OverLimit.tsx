import { useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { FieldRow } from '@/components/FieldRow.tsx';
import { Input } from '@/components/ui/input.tsx';
import { type Review, send } from '../api.ts';
import { LIMIT_RULE, sentence, tokensIn } from '../settings/forms.ts';
import { Bar, type Said } from './Bar.tsx';
import { nextLimit } from './tokens.ts';
import type { Sending } from './useSending.ts';

type Over = { /** A loop on auto always has a limit, so you can only raise it. */ isAuto: boolean; /** Another limit would not help, because lgtm can't count. */ isBlind: boolean; millions: string; setMillions: (millions: string) => void; limit: number | null; set: (limit: number | null) => void; oneStep: () => void };

/** Your choice for a task that used more tokens than it may. */
export function useOverLimit(review: Review, { run }: Sending, onSaid: (said: Said) => void): Over {
  // What you typed stays while the page loads again. Another stop at the limit has other numbers, so there it begins anew.
  const [typed, setTyped] = useState<{ used: number; millions: string } | null>(null);
  const { overLimit } = review;
  const millions = typed?.used === overLimit?.used && typed ? typed.millions : overLimit ? String(nextLimit(overLimit)) : '';
  const step = review.steps.find(({ state }) => state === 'now')?.name;
  const answer = (path: string, body: object, text: string) => void run(async () => {
    await send('POST', `/api/tasks/${review.id}/${path}`, body);
    onSaid({ text, yes: false });
  });
  return {
    isAuto: review.rounds?.of === 'auto',
    isBlind: !!overLimit?.uncounted,
    millions,
    setMillions: (text) => setTyped({ used: overLimit!.used, millions: text }),
    limit: tokensIn(millions),
    set: (limit) => answer('token-limit', { limit }, `Saved. ${step} is next.`),
    oneStep: () => answer('retry', { why: '' }, `${step} is next, and then the limit counts again.`),
  };
}

export function OverLimit({ over: { isAuto, isBlind, millions, setMillions, limit, oneStep }, sending: { busy } }: { over: Over; sending: Sending }) {
  if (isBlind) return <p className="text-soft">A loop on auto needs its limit, so lgtm asks you before each step until it can count again. A new version of Claude Code can be the reason. Look for an update of lgtm.</p>;
  return (
    <div className="space-y-4">
      <FieldRow
        label="New limit for this task, in million weighted tokens" help={isAuto ? 'A loop on auto always has a limit. Other tasks keep theirs.' : 'Other tasks keep the limit in Settings.'}
        problem={limit === null ? { text: sentence(LIMIT_RULE), tone: 'red' } : undefined}
      >
        {(row) => <Input {...row} value={millions} inputMode="decimal" autoComplete="off" className="w-24" onChange={(event) => setMillions(event.target.value)} />}
      </FieldRow>
      <div>
        <ActButton variant="outline" busy={busy} onClick={oneStep}>Let one more step run</ActButton>
        <p className="mt-1 text-small text-soft">The limit stays, so the task asks you again after that.</p>
      </div>
    </div>
  );
}

export const OverLimitBar = ({ over: { isAuto, isBlind, limit, millions, set, oneStep }, sending: { busy, problem } }: { over: Over; sending: Sending }) => isBlind ? (
  <Bar problem={problem}><ActButton size="lg" busy={busy} onClick={oneStep}>Let one more step run</ActButton></Bar>
) : (
  <Bar problem={problem}>
    {!isAuto && <ActButton size="lg" variant="outline" busy={busy} className="px-3" onClick={() => set(null)}>Remove the limit</ActButton>}
    <ActButton size="lg" busy={busy || limit === null} className="px-3 leading-tight whitespace-normal @max-2xl:min-w-0 @max-2xl:flex-1" onClick={() => set(limit)}>{limit === null ? 'Raise it' : `Raise it to ${Number(millions)} million`}</ActButton>
  </Bar>
);

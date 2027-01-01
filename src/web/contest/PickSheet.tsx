import { useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Button } from '@/components/ui/button.tsx';
import { wordsFor } from '../../core/landing.ts';
import { send } from '../api.ts';
import { thingsToKnow } from '../review/know.ts';
import { useSending } from '../review/useSending.ts';
import { Tick } from '../settings/fields.tsx';
import { Sheet } from '../shell/Sheet.tsx';
import { count, lacksProof } from '../words.ts';
import { type Attempt, yesesLeft } from './rows.ts';

type Props = { attempt: Attempt; others: string[]; reload: () => Promise<void>; onClose: () => void };

/** The pick is your yes, so it says the same as the yes on a task page. Everything risky needs a tick of its own. */
export function PickSheet({ attempt, others, reload, onClose }: Props) {
  const { id, landing, version, commit, goesAlong, decisions } = attempt;
  const { letter } = attempt.contest!;
  const { all, risky } = yesesLeft(attempt);
  const [ticked, setTicked] = useState<string[]>([]);
  const { busy, problem, run } = useSending(reload);
  const known = thingsToKnow(attempt);
  const unproven = decisions.filter(lacksProof).length;
  const pick = () => void run(async () => {
    // Your yes counts for what stood on the page, so these count as seen too.
    await Promise.allSettled(decisions.filter(({ looked }) => !looked).map(({ decision, look }) => send('POST', `/api/tasks/${id}/looks`, { decision: decision.id, look })));
    await send('POST', `/api/tasks/${id}/approve`, { parts: all, version, commit, goesAlong });
  }).then((went) => went && onClose());
  return (
    <Sheet title={`Pick attempt ${letter}?`} onClose={onClose}>
      <div className="space-y-4">
        <p>{others.length > 0 && `Attempt ${others.join(' and ')} ${others.length > 1 ? 'end' : 'ends'}. `}{wordsFor(landing).means}</p>
        {known.length > 0 && (
          <ul className="space-y-2 text-amber">
            {known.map(({ key, text, names }) => <li key={key} className="break-words">{text}{names.length > 0 && <span className="block text-small text-soft">{names.join(', ')}</span>}</li>)}
          </ul>
        )}
        {unproven > 0 && <p className="text-amber">No proof for {count(unproven, 'decision')}. Your yes is saved as "approved without evidence".</p>}
        {risky.length > 0 && (
          <div>
            <p className="text-small text-soft">High risk. Look at each of these first.</p>
            {risky.map((part) => <Tick key={part.id} at="" label={`I looked at: ${part.name}`} on={ticked.includes(part.id)} onChange={(on) => setTicked((last) => (on ? [...last, part.id] : last.filter((one) => one !== part.id)))} />)}
          </div>
        )}
        {problem && <p role="alert" className="text-red">{problem}</p>}
        <div className="flex justify-end gap-2">
          <Button data-first variant="outline" onClick={onClose}>Cancel</Button>
          <ActButton busy={busy || ticked.length < risky.length} onClick={pick}>Pick {letter}</ActButton>
        </div>
      </div>
    </Sheet>
  );
}

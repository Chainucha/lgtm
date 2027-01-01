import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import type { Review } from '../api.ts';
import { Marked } from './Advice.tsx';
import { roundsHead } from './story.ts';

type RoundsView = NonNullable<Review['rounds']>;

const SHOWN = 3;
/** One item can be the whole reason of a code review, so a round shows only the first ones. */
const NAMED = 4;

/** What a loop tried without you, the newest round last. */
export function Rounds({ rounds, now }: { rounds: RoundsView; now: number | null }) {
  const [all, setAll] = useState(false);
  const { failed } = rounds;
  const folded = failed.filter(({ isOld }, i) => isOld || i < failed.length - SHOWN).length;
  const shown = all ? failed : failed.slice(folded);
  return (
    <section aria-label="Rounds" className="space-y-2 pt-1 text-label">
      <h2 className="font-bold">{roundsHead(rounds, now)}</h2>
      {folded > 0 && <Button variant="ghost" size="sm" className="-ml-3" aria-expanded={all} onClick={() => setAll(!all)}>{all ? `Hide ${folded} earlier` : `Show ${folded} earlier`}</Button>}
      {shown.length > 0 && <ol className="space-y-2">{shown.map((round) => <Failed key={round.at} round={round} />)}</ol>}
    </section>
  );
}

function Failed({ round: { number, step, failed, did, advice, isOld } }: { round: RoundsView['failed'][number] }) {
  const more = failed.length - NAMED;
  return (
    <li className={`space-y-0.5 border-l-2 border-input pl-3 break-words ${isOld ? 'text-soft' : ''}`}>
      <p><span className="font-medium">Round {number}</span>, {step} failed{isOld && ', before you last looked'}</p>
      <ul className="text-small text-soft">
        {failed.slice(0, NAMED).map((one) => <li key={one} className="line-clamp-3">{one.replace(/^(the|no) /, (word) => word[0]!.toUpperCase() + word.slice(1))}</li>)}
        {more > 0 && <li>and {more} more</li>}
      </ul>
      {(did || advice) && (
        <details className="text-small text-soft">
          <summary className="w-fit content-center hover:text-text pointer-coarse:min-h-11">{advice ? 'What it tried, and the advice after it' : 'What it tried'}</summary>
          {did && <p>{did}</p>}
          {advice && <div className="mt-1"><p className="font-medium">The adviser said</p><Marked text={advice} className="" /></div>}
        </details>
      )}
      {advice === null && <p className="text-small text-soft">lgtm asked the adviser after this round.</p>}
    </li>
  );
}

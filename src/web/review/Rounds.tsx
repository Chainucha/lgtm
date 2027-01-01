import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import type { Rung } from '../../core/help.ts';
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

const AFTER: Record<Rung, string> = { adviser: 'and the advice after it', researcher: 'and the facts after it', brainstorm: 'and the proposals after it' };
const atStart = (words: string) => `${words[0]!.toUpperCase()}${words.slice(1)}`;

function Failed({ round: { number, step, failed, did, help, leftOut, isOld } }: { round: RoundsView['failed'][number] }) {
  const more = failed.length - NAMED;
  const came = help?.said.filter(({ text }) => text !== undefined) ?? [];
  const silent = help?.said.filter(({ text }) => text === undefined) ?? [];
  return (
    <li className={`space-y-0.5 border-l-2 border-input pl-3 break-words ${isOld ? 'text-soft' : ''}`}>
      <p><span className="font-medium">Round {number}</span>, {step} failed{isOld && ', before you last looked'}</p>
      <ul className="text-small text-soft">
        {failed.slice(0, NAMED).map((one) => <li key={one} className="line-clamp-3">{one.replace(/^(the|no|criterion) /, (word) => word[0]!.toUpperCase() + word.slice(1))}</li>)}
        {more > 0 && <li>and {more} more</li>}
      </ul>
      {(did || came.length > 0) && (
        <details className="text-small text-soft">
          <summary className="w-fit content-center hover:text-text pointer-coarse:min-h-11">{help && came.length > 0 ? `What it tried, ${AFTER[help.rung]}` : 'What it tried'}</summary>
          {did && <p>{did}</p>}
          {came.map(({ who, text }) => <div key={who} className="mt-1"><p className="font-medium">{atStart(who)} said</p><Marked text={text!} className="" /></div>)}
        </details>
      )}
      {silent.map(({ who, none }) => <p key={who} className="text-small text-soft">lgtm asked {who} after this round. {none === undefined ? 'The answer is not here yet.' : `Nothing came. ${none.replace(/\.$/, '')}.`}</p>)}
      {leftOut && <p className="text-small text-soft">{leftOut}</p>}
    </li>
  );
}

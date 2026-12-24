import type { Review } from '../api.ts';
import { byNeed } from '../words.ts';
import { Comments } from './Comments.tsx';
import { Proof } from './Proof.tsx';
import { VerdictText } from './Verdict.tsx';
import { Button } from '@/components/ui/button.tsx';
import { useState } from 'react';

type Props = { review: Review; seen: string[]; see: (id: string) => void; reload: () => Promise<void> };

/** One decision at a time. You look at its proof, then come back to the list for the next one. */
export function Scan({ review, seen, see, reload }: Props) {
  const decisions = byNeed(review.decisions);
  const [chosen, setChosen] = useState<string | null>(null);
  const current = decisions.find(({ decision }) => decision.id === chosen) ?? decisions.find(({ decision }) => !seen.includes(decision.id)) ?? decisions[0];
  if (!current) return <p className="text-soft">This task has no decisions written down, so there is nothing to compare the work with.</p>;
  const { id, text } = current.decision;
  const next = decisions.find(({ decision }) => decision.id !== id && !seen.includes(decision.id));

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(260px,360px)_1fr]">
      <nav aria-label="Your decisions">
        <h2 className="mb-2 font-medium text-soft">What you decided</h2>
        <ul className="space-y-1">
          {decisions.map((judged) => (
            <li key={judged.decision.id}>
              <button
                type="button"
                aria-current={judged === current}
                onClick={() => setChosen(judged.decision.id)}
                className={`w-full rounded-md border px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-ring ${judged === current ? 'border-primary bg-secondary' : 'border-transparent hover:bg-panel'}`}
              >
                <span className="block break-words">{judged.decision.text}</span>
                <span className="block text-[13px]">
                  <VerdictText {...judged} />
                  {seen.includes(judged.decision.id) && <span className="text-soft">, looked at</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </nav>
      <article className="space-y-5 rounded-md border border-faint bg-panel/40 p-5">
        <header>
          <h2 className="text-xl leading-snug font-medium break-words">{text}</h2>
          <p><VerdictText {...current} /></p>
        </header>
        <Proof judged={current} review={review} />
        <Comments key={id} review={review} decision={id} label="Want something different here?" reload={reload} />
        <Button
          variant="outline"
          onClick={() => {
            see(id);
            setChosen(next?.decision.id ?? id);
          }}
        >
          {next ? 'Looked at it, next one' : seen.includes(id) ? 'Looked at everything' : 'Looked at it'}
        </Button>
      </article>
    </div>
  );
}

import { Button } from '@/components/ui/button.tsx';
import type { Review } from '../api.ts';
import { byNeed } from '../words.ts';
import { Comments } from './Comments.tsx';
import { Proof } from './Proof.tsx';
import { VerdictText } from './Verdict.tsx';

type Props = { review: Review; seen: string[]; see: (id: string) => void; reload: () => Promise<void> };

/** Every decision below the other, so you walk through the whole task once from top to bottom. */
export function Tour({ review, seen, see, reload }: Props) {
  if (!review.decisions.length) return <p className="text-soft">This task has no decisions written down, so there is nothing to compare the work with.</p>;
  return (
    <ol className="space-y-6">
      {byNeed(review.decisions).map((judged, i) => (
        <li key={judged.decision.id} className="grid gap-5 rounded-md border border-faint bg-panel/40 p-5 lg:grid-cols-[1fr_minmax(260px,340px)]">
          <div className="space-y-4">
            <header>
              <h2 className="text-xl leading-snug font-medium break-words">{i + 1}. {judged.decision.text}</h2>
              <p><VerdictText {...judged} /></p>
            </header>
            <Proof judged={judged} review={review} />
          </div>
          <div className="space-y-4">
            <Comments review={review} decision={judged.decision.id} label="Want something different here?" reload={reload} />
            {seen.includes(judged.decision.id)
              ? <p className="text-soft">Looked at</p>
              : <Button variant="outline" size="sm" onClick={() => see(judged.decision.id)}>Looked at it</Button>}
          </div>
        </li>
      ))}
    </ol>
  );
}

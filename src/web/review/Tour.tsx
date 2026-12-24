import { Button } from '@/components/ui/button.tsx';
import { byNeed, isProven, provenLine } from '../words.ts';
import { Comments } from './Comments.tsx';
import { Heading } from './Heading.tsx';
import { Proof } from './Proof.tsx';
import type { LayoutProps } from './Scan.tsx';
import { VerdictText } from './Verdict.tsx';

/** Every decision below the other, so you walk through the whole task once from top to bottom. */
export function Tour({ review, seen, see, reload, asking, ask }: LayoutProps) {
  const calm = !review.yourTurn && !review.canRetry;
  return (
    <div className="space-y-4">
      <p className="text-soft">{provenLine(review.decisions)}</p>
      <ol className="space-y-4">
        {byNeed(review.decisions).map((judged, i) => {
          const { id, text } = judged.decision;
          return (
            <li key={id} className="space-y-4 rounded-md border border-faint bg-panel/40 p-4 sm:p-5">
              <header className="space-y-2">
                <Heading text={text} number={i + 1} />
                {!isProven(judged) && <p><VerdictText {...judged} calm={calm} /></p>}
              </header>
              <Proof judged={judged} review={review} reload={reload} goOn={(label) => ask(id, label)} />
              <div className="flex flex-wrap items-start gap-2">
                {!calm && (seen.includes(id)
                  ? <p className="flex h-8 items-center text-soft">✓ Looked at</p>
                  : <Button variant="outline" size="sm" onClick={() => see(id)}>Looked at it</Button>)}
                <div className="min-w-0 has-[textarea]:w-full has-[ul]:w-full"><Comments review={review} decision={id} reload={reload} {...(asking?.decision === id && { label: asking.label })} /></div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

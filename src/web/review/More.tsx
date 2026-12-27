import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button.tsx';
import type { Review } from '../api.ts';
import { count } from '../words.ts';
import { Advice } from './Advice.tsx';
import { Checks } from './Checks.tsx';
import { Code } from './Code.tsx';
import { type Asking, Comments } from './Comments.tsx';
import { hasCode, linesIn } from './files.ts';
import { InShort } from './InShort.tsx';
import { LostTests } from './Since.tsx';
import type { Sending } from './useSending.ts';

const Fold = ({ title, open = false, children }: { title: string; open?: boolean; children: ReactNode }) => (
  <details open={open} className="group/fold">
    <summary className="flex min-h-12 list-none items-center justify-between gap-3 py-2 text-label [&::-webkit-details-marker]:hidden"><span className="min-w-0 break-words">{title}</span><ChevronDown aria-hidden className="size-4 shrink-0 text-soft group-open/fold:rotate-180" /></summary>
    <div className="space-y-3 pb-4">{children}</div>
  </details>
);

type Props = { review: Review; sending: Sending; reload: () => Promise<void>; onAsk: (asking: Asking) => void };

/** What does not belong to one decision, as far as there is any. */
export function More({ review, sending, reload, onAsk }: Props) {
  // A stopped task shows what failed higher up, because there that is the proof.
  const checks = review.canRetry ? review.checks.filter(({ ok }) => ok) : review.checks;
  const failed = checks.filter(({ ok }) => !ok).length;
  const { files } = review;
  return (
    <div className="divide-y divide-faint border-y border-faint empty:hidden">
      {!review.yourTurn && review.tests && <div className="py-3 empty:hidden"><LostTests tests={review.tests} /></div>}
      {checks.length > 0 && (
        <Fold title={failed ? `${count(failed, 'check')} failed` : `${count(checks.length, 'check')} passed`} open={failed > 0 || checks.some(({ isNew }) => isNew)}><Checks review={review} checks={checks} /></Fold>
      )}
      {hasCode(review) && <Fold title={files.length ? `Code, ${count(files.length, 'file')}, ${count(linesIn(files), 'line')}` : 'Code'}><Code review={review} /></Fold>}
      <Words {...{ review, sending, reload, onAsk }} />
    </div>
  );
}

/** What was said about the task. The worker's own words come last, because they are not proof. */
function Words({ review, sending, reload, onAsk, open = false }: Props & { open?: boolean }) {
  const own = review.comments.filter((comment) => comment.decision === null).length;
  const { summary } = review;
  return (
    <>
      {own > 0 && <Fold title={`Comments on the whole task, ${own}`} open><Comments review={review} about={null} sending={sending} /></Fold>}
      {review.yourTurn && <Button variant="ghost" className="h-12 w-full justify-start rounded-none px-0" onClick={() => onAsk({ about: [null] })}>Comment on the whole task</Button>}
      {summary && (
        <Fold title={`What ${summary.who === 'Your terminal' ? 'your terminal' : summary.who} says. This is not proof`} open={open}>
          <p className="break-words">{summary.why}</p>
          {summary.proof.map((text, i) => <pre key={i} className="font-sans break-words whitespace-pre-wrap text-soft">{text}</pre>)}
        </Fold>
      )}
      {review.yourTurn && <div className="py-3"><Advice review={review} reload={reload} /></div>}
    </>
  );
}

/** On the desk, where the checks and the code have a tab of their own. */
export const DeskMore = (props: Props) => (
  <>
    <InShort review={props.review} />
    <div className="divide-y divide-faint border-y border-faint empty:hidden"><Words {...props} open /></div>
  </>
);

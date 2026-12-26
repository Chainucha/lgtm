import type { ReactNode } from 'react';
import type { Review } from '../api.ts';
import { count } from '../words.ts';
import { Changes } from './Changes.tsx';
import { Checks } from './Checks.tsx';
import { Comments } from './Comments.tsx';
import { LostTests, Since, TimesLine } from './Since.tsx';

const Fold = ({ title, open = false, children }: { title: string; open?: boolean; children: ReactNode }) => (
  <details open={open}>
    <summary className="cursor-pointer py-1 font-medium">{title}</summary>
    <div className="pt-2 pb-4">{children}</div>
  </details>
);

/** Everything that is not about one decision, as far as there is any. The worker's own words come last, because they are not proof. */
export function More({ review, reload }: { review: Review; reload: () => Promise<void> }) {
  const failed = review.checks.filter((check) => !check.ok).length;
  const own = review.comments.filter((comment) => comment.decision === null).length;
  return (
    <div className="space-y-2">
      {review.since && <Since since={review.since} />}
      {review.tests && <LostTests tests={review.tests} />}
      {review.checks.length > 0 && (
        <Fold title={failed ? `${count(failed, 'check')} failed` : `${count(review.checks.length, 'check')} passed`} open={failed > 0 || review.checks.some((check) => check.isNew)}><Checks review={review} /></Fold>
      )}
      {review.files.length > 0 && <Fold title={`Code, ${count(review.files.length, 'file')}`}><Changes files={review.files} /></Fold>}
      {(own > 0 || review.yourTurn) && (
        <Fold title={own ? `Comments about the whole task, ${own}` : 'Comment on the whole task'} open={own > 0}>
          <Comments review={review} decision={null} reload={reload} />
        </Fold>
      )}
      {review.summary && (
        <Fold title={`What ${review.summary.who === 'Your terminal' ? 'your terminal' : review.summary.who} says about it. This is not proof`}>
          <p className="break-words">{review.summary.why}</p>
          {review.summary.proof.map((text, i) => <pre key={i} className="mt-2 font-sans break-words whitespace-pre-wrap text-soft">{text}</pre>)}
        </Fold>
      )}
      <TimesLine times={review.times} open={review.open} />
    </div>
  );
}

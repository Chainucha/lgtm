import type { ReactNode } from 'react';
import type { Review } from '../api.ts';
import { count, timeOf } from '../words.ts';
import { Changes } from './Changes.tsx';
import { Checks } from './Checks.tsx';
import { Comments } from './Comments.tsx';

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
    <div className="space-y-2 empty:hidden">
      {review.checks.length > 0 && (
        <Fold title={failed ? `${count(failed, 'check')} failed` : `${count(review.checks.length, 'check')} passed`} open={failed > 0 || review.checks.some((check) => check.isNew)}><Checks review={review} /></Fold>
      )}
      {review.files.length > 0 && <Fold title={`Code, ${count(review.files.length, 'file')}`}><Changes review={review} /></Fold>}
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
      <Fold title="History">
        <ol className="space-y-1 text-soft">
          {review.path.map((line, i) => (
            <li key={i} className="break-words">
              <time className="mr-2 tabular-nums">{timeOf(line.at)}</time>
              {line.what}{line.why && `. ${line.why}`}
              {line.proof.length > 0 && (
                <details className="ml-4">
                  <summary className="cursor-pointer text-primary">What was handed over</summary>
                  <pre className="py-2 font-sans break-words whitespace-pre-wrap">{line.proof.join('\n')}</pre>
                </details>
              )}
            </li>
          ))}
        </ol>
      </Fold>
    </div>
  );
}

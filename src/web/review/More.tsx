import type { ReactNode } from 'react';
import type { Review } from '../api.ts';
import { count } from '../words.ts';
import { Changes } from './Changes.tsx';
import { Checks } from './Checks.tsx';
import { Comments } from './Comments.tsx';

const Fold = ({ title, open = false, children }: { title: string; open?: boolean; children: ReactNode }) => (
  <details open={open} className="border-t border-faint">
    <summary className="cursor-pointer py-3 font-medium">{title}</summary>
    <div className="pb-5">{children}</div>
  </details>
);

/** Everything that is not about one decision. The worker's own words come last, because they are not proof. */
export function More({ review, reload }: { review: Review; reload: () => Promise<void> }) {
  const failed = review.checks.filter((check) => !check.ok).length;
  const own = review.comments.filter((comment) => comment.decision === null).length;
  const title = failed ? `${count(failed, 'check')} failed` : review.checks.length ? `${count(review.checks.length, 'check')} passed` : 'No checks';
  return (
    <div>
      <Fold title={title} open={failed > 0 || review.checks.some((check) => check.isNew)}><Checks review={review} /></Fold>
      <Fold title={`Code, ${count(review.files.length, 'file')}`}><Changes review={review} /></Fold>
      <Fold title={own ? `Comments about the whole task, ${own}` : 'Comment on the whole task'} open={own > 0}>
        <Comments review={review} decision={null} label="Your comment" reload={reload} />
      </Fold>
      {review.summary && (
        <Fold title={`What ${review.summary.who === 'Your terminal' ? 'your terminal' : review.summary.who} says about it. This is not proof`}>
          <p className="break-words">{review.summary.why}</p>
          {review.summary.proof.map((text, i) => <pre key={i} className="mt-2 font-sans break-words whitespace-pre-wrap text-soft">{text}</pre>)}
        </Fold>
      )}
      <Fold title="History">
        <ol className="space-y-1 text-soft">
          {review.history.map((line, i) => (
            <li key={i} className="break-words">
              <time className="mr-2 tabular-nums">{new Date(line.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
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

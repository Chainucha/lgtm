import type { Review } from '../api.ts';
import type { Judged } from './Proof.tsx';
import { Words } from './Words.tsx';

/** Stands over the title of a decision, because the title is what you asked. */
export const AskedLabel = () => <p className="text-small text-soft">You asked</p>;

/** The last thing you said about a decision when you sent the work back. */
export const lastSaid = ({ comments }: Review, { decision }: Judged) => comments.findLast((comment) => comment.sent && comment.decision === decision.id);

/** The rest of what you asked, in your words: the details of the decision, and what you said about it later. */
export function AskedMore({ review, judged, details }: { review: Review; judged: Judged; details: string }) {
  const said = lastSaid(review, judged);
  return (
    <>
      {details && <Words text={details} cut="line-clamp-2" className="text-soft" />}
      {said && <div><p className="text-small text-soft">Then you said</p><Words text={said.text} cut="line-clamp-2" /></div>}
    </>
  );
}

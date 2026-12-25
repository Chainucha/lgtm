import type { ReactNode, Ref } from 'react';
import { Button } from '@/components/ui/button.tsx';
import type { Review } from '../api.ts';
import { isProven, splitDecision, timeOf } from '../words.ts';
import { Comments } from './Comments.tsx';
import type { Decided } from './decided.ts';
import { Heading } from './Heading.tsx';
import { Proof } from './Proof.tsx';
import { VerdictText } from './Verdict.tsx';

export type LayoutProps = {
  review: Review;
  seen: string[];
  see: (id: string) => void;
  reload: () => Promise<void>;
  /** The question that the comment box of one decision opens with. */
  asking: { decision: string; label: string } | null;
  ask: (decision: string, label: string) => void;
  /** Between one at a time and all of them. Not there for a single decision. */
  toggle: ReactNode;
};

/** Nothing here is an alarm while the task doesn't need you. */
export const isCalm = (review: Review) => !review.yourTurn && !review.canRetry;

type Props = Pick<LayoutProps, 'review' | 'reload' | 'asking' | 'ask'> & {
  branch: Decided;
  /** Shows the number of the decision, where no list does. */
  numbered?: boolean;
  /** Goes to the decision this one follows from. */
  onParent: (parent: Decided) => void;
  headingRef?: Ref<HTMLHeadingElement>;
  /** The list beside it says the verdict already on a wide screen. */
  besideList?: boolean;
  looked: ReactNode;
};

/** One decision with its proof, and what you can say about it. */
export function Article({ branch: { item: judged, number, parent }, numbered = false, onParent, review, reload, asking, ask, headingRef, besideList = false, looked }: Props) {
  const { id, text, at } = judged.decision;
  const when = at === undefined ? '' : timeOf(at);
  return (
    <article className="min-w-0 space-y-4">
      <header className="space-y-2">
        {parent && (
          <button type="button" onClick={() => onParent(parent)} className="-mt-0.5 mb-0.5 block min-h-6 cursor-pointer rounded-md text-left text-[13px] leading-[18px] break-words text-soft underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">
            Follows from {parent.number}, {splitDecision(parent.item.decision.text).title}
          </button>
        )}
        <Heading {...(headingRef && { ref: headingRef })} {...(numbered && { number })} text={text} />
        {!isProven(judged) && <p className={besideList ? 'lg:hidden' : ''}><VerdictText {...judged} calm={isCalm(review)} /></p>}
      </header>
      <Proof key={`proof ${id}`} judged={judged} review={review} reload={reload} goOn={(label) => ask(id, label)} />
      <div className="flex flex-wrap items-start gap-2 empty:hidden">
        {!isCalm(review) && looked}
        <div className="min-w-0 empty:hidden has-[textarea]:w-full has-[ul]:w-full"><Comments key={id} review={review} decision={id} reload={reload} {...(asking?.decision === id && { label: asking.label })} /></div>
      </div>
      {when && <p className="text-[13px] leading-[18px] text-dim">Decided {when.includes(',') ? 'on' : 'at'} {when}</p>}
    </article>
  );
}

export const LookedButton = ({ children, onClick }: { children: string; onClick: () => void }) => <Button variant="outline" size="sm" onClick={onClick}>{children}</Button>;

import type { ReactNode, Ref } from 'react';
import { Button } from '@/components/ui/button.tsx';
import type { Review } from '../api.ts';
import { isProven } from '../words.ts';
import { Comments } from './Comments.tsx';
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
  judged: Review['decisions'][number];
  headingRef?: Ref<HTMLHeadingElement>;
  /** The list beside it says the verdict already on a wide screen. */
  besideList?: boolean;
  looked: ReactNode;
};

/** One decision with its proof, and what you can say about it. */
export function Article({ judged, review, reload, asking, ask, headingRef, besideList = false, looked }: Props) {
  const { id, text } = judged.decision;
  return (
    <article className="min-w-0 space-y-4">
      <header className="space-y-2">
        <Heading {...(headingRef && { ref: headingRef })} text={text} />
        {!isProven(judged) && <p className={besideList ? 'lg:hidden' : ''}><VerdictText {...judged} calm={isCalm(review)} /></p>}
      </header>
      <Proof key={`proof ${id}`} judged={judged} review={review} reload={reload} goOn={(label) => ask(id, label)} />
      <div className="flex flex-wrap items-start gap-2 empty:hidden">
        {!isCalm(review) && looked}
        <div className="min-w-0 empty:hidden has-[textarea]:w-full has-[ul]:w-full"><Comments key={id} review={review} decision={id} reload={reload} {...(asking?.decision === id && { label: asking.label })} /></div>
      </div>
    </article>
  );
}

export const LookedButton = ({ children, onClick }: { children: string; onClick: () => void }) => <Button variant="outline" size="sm" onClick={onClick}>{children}</Button>;

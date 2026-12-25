import { ChevronRight, TriangleAlert } from 'lucide-react';
import { ActButton } from '@/components/ActButton.tsx';
import { type Review, send } from '../api.ts';
import type { Asking } from './Comments.tsx';
import type { Ask, Known } from './know.ts';
import type { Sending } from './useSending.ts';

/** One line for all of it, because the proof is what you came for. */
export const HeadsUpRow = ({ known, onOpen }: { known: Known[]; onOpen: () => void }) => (
  <button type="button" onClick={onOpen} className="-mx-2 flex h-11 w-[calc(100%+1rem)] cursor-pointer items-center gap-2 rounded-md px-2 text-left text-label text-amber hover:bg-panel focus-visible:outline-2 focus-visible:outline-ring">
    <TriangleAlert aria-hidden className="size-4 shrink-0" />
    <span className="min-w-0 flex-1 truncate">{known.length === 1 ? known[0]!.short : `${known.length} things to know before your yes`}</span>
    <ChevronRight aria-hidden className="size-4 shrink-0" />
  </button>
);

/** Asks the worker about the whole task. Like every change it goes out when you send it. */
export const saveAsk = (review: Review, { comment }: Ask) => send('POST', `/api/tasks/${review.id}/comments`, { decision: null, text: comment });

type Props = {
  review: Review;
  known: Known[];
  sending: Sending;
  onAsk: (asking: Asking) => void;
  /** Its button stands at the thumb already. */
  without?: Known | undefined;
};

export const HeadsUp = ({ review, known, sending, onAsk, without }: Props) => (
  <ul className="space-y-3">
    {known.map(({ key, text, names, ask }) => {
      const asked = ask && review.comments.some((comment) => comment.decision === null && !comment.sent && comment.text === ask.comment);
      return (
        <li key={key} className="flex gap-3 rounded-lg border border-amber p-3">
          <TriangleAlert aria-hidden className="mt-1 size-4 shrink-0 text-amber" />
          <div className="min-w-0 flex-1 space-y-2">
            <p className="break-words">{text}</p>
            {names.length > 0 && <ul className="max-h-40 space-y-1 overflow-y-auto text-label text-soft">{names.map((name) => <li key={name} className="break-words">{name}</li>)}</ul>}
            {asked && <p className="text-small text-soft">You ask. It goes out at the end.</p>}
            {ask && !asked && key !== without?.key && (
              <ActButton size="sm" variant="outline" busy={sending.busy} onClick={() => (ask.edit ? onAsk({ about: [null], label: ask.button, text: ask.comment }) : void sending.run(() => saveAsk(review, ask)))}>{ask.button}</ActButton>
            )}
          </div>
        </li>
      );
    })}
  </ul>
);

import { ChevronRight } from 'lucide-react';
import type { Review, SessionLine } from '../api.ts';
import { count } from '../words.ts';
import { countWords, partGraphOf } from './graph.ts';

export const partsAddress = (task: number) => `#/task/${task}/parts`;

/** On a phone, the way to the parts of a task. */
export const PartsRow = ({ review, sessions }: { review: Review; sessions: SessionLine[] | null }) => (
  <a href={partsAddress(review.id)} className="-mx-2 flex min-h-11 items-center gap-2 rounded-md px-2 py-2 text-label hover:bg-panel focus-visible:outline-2 focus-visible:outline-ring">
    <span className="min-w-0 flex-1 break-words">{count(review.parts.length, 'part')} <span className="text-soft">{countWords(partGraphOf(review, sessions, Date.now()).parts)}</span></span>
    <ChevronRight aria-hidden className="size-4 shrink-0 text-soft" />
  </a>
);

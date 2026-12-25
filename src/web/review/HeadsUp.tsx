import { ChevronRight, TriangleAlert } from 'lucide-react';
import type { Known } from './know.ts';

/** One line for all of it, because the proof is what you came for. */
export const HeadsUpRow = ({ known, onOpen }: { known: Known[]; onOpen: () => void }) => (
  <button type="button" onClick={onOpen} className="-mx-2 flex h-11 w-[calc(100%+1rem)] cursor-pointer items-center gap-2 rounded-md px-2 text-left text-label text-amber hover:bg-panel focus-visible:outline-2 focus-visible:outline-ring">
    <TriangleAlert aria-hidden className="size-4 shrink-0" />
    <span className="min-w-0 flex-1 truncate">{known.length === 1 ? known[0]!.short : `${known.length} things to know before your yes`}</span>
    <ChevronRight aria-hidden className="size-4 shrink-0" />
  </button>
);

export const HeadsUp = ({ known }: { known: Known[] }) => (
  <ul className="space-y-3">
    {known.map(({ key, text, names }) => (
      <li key={key} className="flex gap-3 rounded-lg border border-amber p-3">
        <TriangleAlert aria-hidden className="mt-1 size-4 shrink-0 text-amber" />
        <div className="min-w-0 flex-1">
          <p className="break-words">{text}</p>
          <ul className="mt-1 max-h-40 overflow-y-auto text-small text-soft">{names.map((name) => <li key={name} className="break-all">{name}</li>)}</ul>
        </div>
      </li>
    ))}
  </ul>
);

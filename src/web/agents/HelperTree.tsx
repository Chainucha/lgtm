import { Check, ChevronDown } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { type Block, firstRows, hiddenWords, helpersIn, type HelperLine, moreAbout, overWords, type Row, timeWords } from './agents.ts';
import { overId } from './useSteady.ts';

const SHOWN = 8;
const OVER_SHOWN = 10;
const CARD_SHOWN = 5;
const LINE = 'border-l border-input pl-3';

/** Something that is over folds before it goes away. */
export const Folds = ({ gone, children }: { gone: boolean; children: ReactNode }) => (
  <div className={`row-in grid transition-[grid-template-rows] duration-180 ease-settle motion-reduce:transition-none ${gone ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'}`}>
    <div className="min-h-0 min-w-0 overflow-hidden">{children}</div>
  </div>
);

type LineProps = { helper: HelperLine; now: number; folded?: boolean; from?: string | null; depth?: number };

function HelperRow({ helper, now, folded = false, from = null, depth = 1 }: LineProps) {
  const [open, setOpen] = useState(false);
  const more = useId();
  const { type, about, state } = helper;
  const { hidden, text } = timeWords(helper, now, folded);
  const over = state === 'finished' || state === 'stopped';
  const tone = state === 'silent' ? 'font-medium text-text' : state === 'waiting' ? 'font-medium text-amber' : 'text-dim';
  return (
    <button
      type="button"
      data-helper={helper.id}
      aria-expanded={open}
      aria-describedby={open ? more : undefined}
      onClick={() => setOpen(!open)}
      className={`flex min-h-9 w-full cursor-pointer flex-wrap items-baseline gap-x-3 rounded-md px-2 py-1.5 text-left leading-[21px] hover:bg-lift focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring sm:flex-nowrap ${over ? 'text-dim' : ''}`}
    >
      <span className={`min-w-0 font-medium sm:max-w-36 sm:shrink-0 @xl:w-36 ${open ? 'break-words' : 'truncate'}`}>
        {state === 'finished' && <Check aria-hidden className="mr-1.5 inline size-4 align-[-3px]" />}{type}
      </span>
      <span className="min-w-0 max-sm:order-last max-sm:basis-full sm:flex-1">
        <span className="sm:flex sm:items-baseline sm:gap-3">
          <span className={`min-w-0 ${over ? '' : 'text-soft'} ${open ? 'block break-words' : 'max-sm:line-clamp-2 sm:block sm:truncate'}`}>{about}</span>
          {from && depth > 2 && <span className={`shrink-0 text-[13px] leading-[18px] text-dim max-sm:block ${depth === 3 ? 'sm:hidden' : ''}`}>started by {from}</span>}
        </span>
        {open && <span id={more} className="mt-1 block text-[13px] leading-[18px] text-dim">{moreAbout(helper, now)}</span>}
      </span>
      <span className={`ml-auto shrink-0 text-[13px] leading-[18px] tabular-nums ${tone}`}><span className="sr-only">, {hidden}</span>{text}</span>
    </button>
  );
}

type RowsProps = { rows: Row[]; now: number; gone: ReadonlySet<string>; depth?: number; from?: string | null; children?: ReactNode };

/** The lists hang in each other, so the depth can be heard too. Deeper than the indent goes, a row says who started it. */
export const HelperRows = ({ rows, now, gone, depth = 1, from = null, children }: RowsProps) => (
  <ul className={depth === 1 ? `@container ${LINE}` : depth === 2 ? `ml-3 ${LINE}` : depth === 3 ? 'sm:ml-3 sm:border-l sm:border-input sm:pl-3' : ''}>
    {rows.map(({ helper, rows }) => (
      <li key={helper.id}>
        <Folds gone={gone.has(helper.id)}>
          <HelperRow helper={helper} now={now} depth={depth} from={from} />
          {rows.length > 0 && <HelperRows rows={rows} now={now} gone={gone} depth={depth + 1} from={helper.type} />}
        </Folds>
      </li>
    ))}
    {children}
  </ul>
);

/** The first few of a long list. The button goes away, so the keyboard goes on at the first new row. */
function useMore(ids: string[], first: number) {
  const [all, setAll] = useState(false);
  const next = useRef<string | null>(null);
  useEffect(() => {
    if (next.current) document.querySelector<HTMLElement>(`[data-helper="${CSS.escape(next.current)}"]`)?.focus();
    next.current = null;
  }, [all]);
  const show = () => {
    next.current = ids[first] ?? null;
    setAll(true);
  };
  return { limit: all ? Infinity : first, show };
}

const More = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => <li><Button variant="ghost" size="sm" className="px-2 text-soft" onClick={onClick}>{children}</Button></li>;

function Over({ block: { key, over }, now }: { block: Block; now: number }) {
  const [open, setOpen] = useState(false);
  const { limit, show } = useMore(over.map(({ id }) => id), OVER_SHOWN);
  return (
    <li>
      <button
        type="button"
        id={overId(key)}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-9 w-full cursor-pointer items-center justify-between gap-3 rounded-md px-2 text-left text-soft hover:bg-lift focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring"
      >
        {overWords(over)}<ChevronDown aria-hidden className={`size-4 shrink-0 ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <ul>
          {over.slice(0, limit).map((helper) => <li key={helper.id}><HelperRow helper={helper} now={now} folded /></li>)}
          {over.length > limit && <More onClick={show}>Show {over.length - limit} more</More>}
        </ul>
      )}
    </li>
  );
}

type TreeProps = { block: Block; now: number; gone: ReadonlySet<string> };

/** Who works for this chat. What is finished is one line. */
export function HelperTree({ block, now, gone }: TreeProps) {
  const lines = helpersIn(block.rows);
  const { limit, show } = useMore(lines.map(({ id }) => id), SHOWN);
  const { rows, more } = firstRows(block.rows, limit);
  if (!lines.length && !block.over.length) return null;
  return (
    <HelperRows rows={rows} now={now} gone={gone}>
      {more > 0 && <More onClick={show}>Show {more} more{lines.slice(limit).every(({ state }) => state === 'working') ? ' at work' : ''}</More>}
      {block.over.length > 0 && <Over block={block} now={now} />}
    </HelperRows>
  );
}

/** The helpers in the details of a card. The Agents page has the rest. */
export function CardHelpers({ block, now, gone }: TreeProps) {
  if (!block.rows.length && !block.hidden?.working) return null;
  return (
    <div className="space-y-1">
      {block.hidden && <p className="text-dim">{hiddenWords(block.hidden)}</p>}
      {block.rows.length > 0 && (
        <>
          <HelperRows rows={firstRows(block.rows, CARD_SHOWN).rows} now={now} gone={gone} />
          <a href="#/agents" className="inline-block rounded-md py-1 text-[13px] leading-[18px] text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">See all on Agents</a>
        </>
      )}
    </div>
  );
}

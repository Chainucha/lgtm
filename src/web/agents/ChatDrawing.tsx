import { Check, ChevronDown } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { BLOCK, Blocks } from '../shell/Blocks.tsx';
import { type Block, drawingOf, hiddenWords, helpersIn, type HelperLine, moreAbout, overWords, type Part, timeWords } from './agents.ts';
import { overId } from './useSteady.ts';

const SHOWN = 8;
const OVER_SHOWN = 10;
const CARD_SHOWN = 5;
const PRESS = `${BLOCK} block w-full cursor-pointer px-3 py-2 text-left hover:bg-lift focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring`;

type HelperProps = { helper: HelperLine; now: number; folded?: boolean };

function HelperBlock({ helper, now, folded = false }: HelperProps) {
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
      className={`${PRESS} ${state === 'waiting' ? 'border-amber' : folded ? 'border-line' : 'border-input'} ${over ? 'text-dim' : ''}`}
    >
      <span className="flex flex-wrap items-baseline gap-x-3 leading-[21px]">
        <span className={`min-w-0 font-medium ${open ? 'break-words' : 'truncate'}`}>
          {state === 'finished' && <Check aria-hidden className="mr-1.5 inline size-4 align-[-3px]" />}{type}
        </span>
        <span className={`ml-auto text-[13px] leading-[18px] tabular-nums ${tone}`}><span className="sr-only">, {hidden}</span>{text}</span>
      </span>
      <span className={`mt-0.5 text-[13px] leading-[18px] break-words ${over ? '' : 'text-soft'} ${open ? 'block' : 'line-clamp-2'}`}>{about}</span>
      {open && <span id={more} className="mt-1 block text-[13px] leading-[18px] text-dim">{moreAbout(helper, now)}</span>}
    </button>
  );
}

/** The first few of a long list. The button goes away, so the keyboard goes on at the first new helper. */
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

/** Everything that is finished, below the drawing over its full width. In a block of its own it would be a narrow, long column. */
function Over({ id, over, now }: { id: string; over: HelperLine[]; now: number }) {
  const { limit, show } = useMore(over.map(({ id }) => id), OVER_SHOWN);
  return (
    <div id={id} className="mt-3 rounded-lg border border-input p-2">
      <ul aria-label={overWords(over)} className="grid items-start gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {over.slice(0, limit).map((helper) => <li key={helper.id}><HelperBlock helper={helper} now={now} folded /></li>)}
      </ul>
      {over.length > limit && <Button variant="ghost" className="mt-1 h-10 px-3 text-soft" onClick={show}>Show {over.length - limit} more</Button>}
    </div>
  );
}

type Props = { block: Block; now: number; gone: ReadonlySet<string> };

/** A chat as blocks and arrows: who it started, and whom those started. What is finished is one block. */
export function ChatDrawing({ block, now, gone, head }: Props & { head: ReactNode }) {
  const [open, setOpen] = useState(false);
  const list = useId();
  const { limit, show } = useMore(helpersIn(block.rows).map(({ id }) => id), SHOWN);
  const draw = (part: Part) => {
    switch (part.kind) {
      case 'chat':
        return head;
      case 'helper':
        return <HelperBlock helper={part.helper} now={now} />;
      case 'more':
        return <button type="button" onClick={show} className={`${PRESS} min-h-10 border-dashed border-input text-soft`}>Show {part.more} more{part.atWork ? ' at work' : ''}</button>;
      case 'counted':
        return <Counted counts={part.counts} />;
      case 'over':
        return (
          <button type="button" id={overId(block.key)} aria-expanded={open} aria-controls={open ? list : undefined} onClick={() => setOpen(!open)} className={`${PRESS} flex min-h-10 items-center justify-between gap-2 border-input text-soft`}>
            {overWords(part.over)}<ChevronDown aria-hidden className={`size-4 shrink-0 ${open ? 'rotate-180' : ''}`} />
          </button>
        );
    }
  };
  return (
    <>
      <Blocks tree={drawingOf(block, limit)} draw={draw} gone={gone} />
      {open && block.over.length > 0 && <Over id={list} over={block.over} now={now} />}
    </>
  );
}

const Counted = ({ counts }: { counts: { working: number; done: number } }) => <p className={`${BLOCK} border-input px-3 py-2 leading-[21px] text-dim`}>{hiddenWords(counts)}</p>;

/** The helpers in the details of a card. The Agents page has the rest. */
export function CardHelpers({ block, now, gone }: Props) {
  if (!block.rows.length && !block.hidden?.working) return null;
  const { children, ...top } = drawingOf(block, CARD_SHOWN);
  const draw = (part: Part) => {
    if (part.kind === 'helper') return <HelperBlock helper={part.helper} now={now} />;
    if (part.kind === 'counted') return <Counted counts={part.counts} />;
    return <p className={`${BLOCK} border-input px-3 py-2 text-center leading-[21px] font-medium`}>{block.task ? 'This task' : 'This chat'}</p>;
  };
  return (
    <div className="space-y-2">
      <Blocks tree={{ ...top, children: children.filter(({ item }) => item.kind === 'helper' || item.kind === 'counted') }} draw={draw} gone={gone} />
      {block.rows.length > 0 && <a href="#/agents" className="inline-block rounded-md py-1 text-[13px] leading-[18px] text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">See all on Agents</a>}
    </div>
  );
}

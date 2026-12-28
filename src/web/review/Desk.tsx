import { type KeyboardEvent, type ReactNode, useRef, useState } from 'react';
import type { Review } from '../api.ts';
import { Checks } from './Checks.tsx';
import { Code } from './Code.tsx';
import { hasCode } from './files.ts';
import { LostTests } from './Since.tsx';

type Tab = 'first' | 'parts' | 'code' | 'checks' | 'more';
type Props = {
  review: Review;
  /** What the first tab is about, such as "Proof". */
  name: string;
  /** Another one begins at the first tab again, so its proof is always what you see first. */
  stop: string;
  first: ReactNode;
  more: ReactNode;
  /** What stays beside it: the task, where you are, and all decisions. */
  aside: ReactNode;
  /** The buttons. They stand still at the bottom of the right part. */
  bar: ReactNode;
  /** The parts of the task have an address of their own, and all the room. */
  parts: { view: ReactNode; isOpen: boolean; onOpen: (open: boolean) => void };
};

/** A review where there is room: the proof in the middle and what it belongs to at the right. Each part scrolls alone. */
export function Desk({ review, name, stop, first, more, aside, bar, parts }: Props) {
  const [chosen, setChosen] = useState<{ tab: Tab; stop: string }>({ tab: 'first', stop });
  const { files, checks, canRetry, yourTurn, tests } = review;
  const failed = !canRetry && checks.some(({ ok }) => !ok);
  const tabs: { tab: Tab; text: string; count?: number; bad?: boolean }[] = [
    { tab: 'first', text: name },
    ...(review.parts.length || parts.isOpen ? [{ tab: 'parts', text: 'Parts', ...(review.parts.length && { count: review.parts.length }) } as const] : []),
    ...(hasCode(review) ? [{ tab: 'code', text: 'Code', count: files.length } as const] : []),
    ...(checks.length ? [{ tab: 'checks', text: 'Checks', count: checks.length, bad: failed } as const] : []),
    { tab: 'more', text: 'More' },
  ];
  if (chosen.stop !== stop) setChosen({ tab: 'first', stop });
  const tab = parts.isOpen ? 'parts' : tabs.some((one) => one.tab === chosen.tab) ? chosen.tab : 'first';
  const choose = (to: Tab) => {
    if (to !== 'parts') setChosen({ tab: to, stop });
    if (parts.isOpen !== (to === 'parts')) parts.onOpen(to === 'parts');
  };
  const list = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    const by = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!by) return;
    event.preventDefault();
    event.stopPropagation();
    const next = (tabs.findIndex((one) => one.tab === tab) + by + tabs.length) % tabs.length;
    choose(tabs[next]!.tab);
    list.current?.querySelectorAll('button')[next]?.focus();
  };
  return (
    <>
      <main className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-line px-3">
          <div ref={list} role="tablist" aria-label="What you see of this task" onKeyDown={onKeyDown} className="flex min-w-0 items-center gap-1">
            {tabs.map((one) => (
              <button
                key={one.tab}
                type="button"
                role="tab"
                id={`tab-${one.tab}`}
                aria-controls="tab-panel"
                aria-selected={one.tab === tab}
                tabIndex={one.tab === tab ? 0 : -1}
                onClick={() => choose(one.tab)}
                className="flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-label text-soft hover:text-text focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring aria-selected:bg-secondary aria-selected:text-text pointer-coarse:h-11"
              >
                {one.text}{one.count !== undefined && <span className={`tabular-nums ${one.bad ? 'text-red' : 'text-soft'}`}>{one.count}{one.bad && <span className="sr-only">, not all passed</span>}</span>}
              </button>
            ))}
          </div>
          <div id="tools" className="flex shrink-0 items-center" />
        </div>
        {/* A picture gets the height that is left in here. */}
        <div key={tab} id="tab-panel" data-scroll role="tabpanel" aria-labelledby={`tab-${tab}`} tabIndex={-1} className="@container-size min-h-0 flex-1 overflow-y-auto outline-none">
          {tab === 'parts' ? <div className="flex min-h-full flex-col">{parts.view}</div> : (
            <div className="mx-auto max-w-5xl space-y-6 px-6 pt-5 pb-8 [--room:calc(100cqh-19rem)]">
              {tab === 'first' && first}
              {tab === 'code' && <Code review={review} open />}
              {tab === 'checks' && <>{!yourTurn && tests && <LostTests tests={tests} />}<Checks review={review} /></>}
              {tab === 'more' && more}
            </div>
          )}
        </div>
      </main>
      {tab !== 'parts' && (
        <aside aria-label="This task" className="flex w-90 shrink-0 flex-col border-l border-line bg-panel">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pt-3 pb-6">{aside}</div>
          {bar}
        </aside>
      )}
    </>
  );
}

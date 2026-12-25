import { ChevronDown } from 'lucide-react';
import { type ReactNode, useId, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import type { SessionLine } from './api.ts';
import { useShow } from './ShowTerminal.tsx';
import { ago } from './words.ts';
import { lineOf, readable, titleOf } from './work.ts';

export const Told = ({ label, text }: { label: string; text: string }) =>
  text ? (
    <div>
      <dt className="text-soft">{label}</dt>
      <dd className="max-h-40 overflow-y-auto break-words whitespace-pre-wrap">{readable(text)}</dd>
    </div>
  ) : null;

export function Time({ at, now, className = 'text-soft' }: { at: number; now: number; className?: string }) {
  const date = new Date(at);
  return <time dateTime={date.toISOString()} title={date.toLocaleString('en-GB')} className={`shrink-0 text-[13px] leading-[18px] tabular-nums ${className}`}>{ago(at, now)}</time>;
}

/** Rare things in a row wait until you point at it, or until the keyboard gets there. They keep their place. On a narrow page they always show. */
export const WAITS = 'opacity-0 max-sm:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100';
/** Makes the title of a row a target as big as the row. */
export const WHOLE_ROW = 'outline-none after:absolute after:inset-0 after:z-1 after:rounded-md focus-visible:after:outline-2 focus-visible:after:outline-ring';

type RowProps = { title: ReactNode; place: string; line: ReactNode; at: number; now: number; button?: ReactNode; arrow?: ReactNode; children?: ReactNode };

/** One look for everything in the list. */
export const ListRow = ({ title, place, line, at, now, button, arrow, children }: RowProps) => (
  <li className="group rounded-md hover:bg-panel">
    <div className="relative flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3 sm:flex-nowrap">
      <div className="min-w-0 flex-1 leading-[21px]">
        <div className="sm:flex sm:gap-3">
          <div className="font-medium break-words">{title}</div>
          <div className="shrink-0 text-dim">{place}</div>
        </div>
        <div className="line-clamp-2 break-words text-soft">{line}</div>
      </div>
      {button && <div className="relative z-10 max-sm:order-last max-sm:basis-full sm:self-center">{button}</div>}
      <Time at={at} now={now} className="w-12 pt-0.5 text-right text-dim sm:w-16" />
      <div className="relative z-10 -my-2 w-9">{arrow}</div>
    </div>
    {children}
  </li>
);

/** One chat in Orca. The row shows its terminal, and the arrow opens what was said. */
export function SessionRow({ session, now, twin }: { session: SessionLine; now: number; twin: boolean }) {
  const [open, setOpen] = useState(false);
  const details = useId();
  const { busy, show, note } = useShow('/api/sessions/show', { id: session.id });
  const { label, text } = lineOf(session);
  const title = titleOf(session);

  return (
    <ListRow
      title={
        <button
          type="button"
          aria-busy={busy}
          title={session.open ? 'Show this terminal in Orca' : 'Its terminal is closed. Show what was said'}
          onClick={session.open ? show : () => setOpen(!open)}
          className={`block cursor-pointer text-left ${WHOLE_ROW}`}
        >
          <span className="line-clamp-2">{title}</span>
        </button>
      }
      place={twin && session.workspace ? `${session.project}, ${session.workspace}` : session.project}
      // The heading says already that it waits for you.
      line={<>{!session.open && 'Terminal closed. '}{session.state === 'waiting' && text ? '' : label && `${label}${text ? ': ' : ''}`}{text}</>}
      at={session.since}
      now={now}
      arrow={
        <Button variant="ghost" size="icon" aria-expanded={open} aria-controls={details} aria-label={`Details of ${title}`} onClick={() => setOpen(!open)} className={open ? '' : WAITS}>
          <ChevronDown aria-hidden className={`text-soft ${open ? 'rotate-180' : ''}`} />
        </Button>
      }
    >
      <p className="px-4 empty:hidden">{note}</p>
      {open && (
        <dl id={details} className="space-y-3 px-4 pb-4">
          <Told label="You asked" text={session.asked} />
          <Told label="It said" text={session.said} />
          <Told label="Workspace" text={session.workspace} />
          <Told label="Branch" text={session.branch} />
          {!session.title && !session.asked && <p className="text-soft">This chat is outside your projects, so lgtm does not show what it is about.</p>}
        </dl>
      )}
    </ListRow>
  );
}

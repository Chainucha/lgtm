import { useId, useState } from 'react';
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

/** One chat in Orca. The row shows its terminal, and the arrow opens what was said. */
export function SessionRow({ session, now, twin }: { session: SessionLine; now: number; twin: boolean }) {
  const [open, setOpen] = useState(false);
  const details = useId();
  const { busy, show, note } = useShow('/api/sessions/show', { id: session.id });
  const { label, text } = lineOf(session);
  const title = titleOf(session);
  const place = twin && session.workspace ? `${session.project}, ${session.workspace}` : session.project;

  return (
    <li className="rounded-md hover:bg-panel">
      <div className="flex items-start gap-1">
        <button
          type="button"
          aria-busy={busy}
          title={session.open ? 'Show this terminal in Orca' : 'Its terminal is closed. Show what was said'}
          onClick={session.open ? show : () => setOpen(!open)}
          className="min-w-0 flex-1 cursor-pointer rounded-md px-4 py-3 text-left focus-visible:outline-2 focus-visible:outline-ring"
        >
          <span className="flex items-baseline gap-3">
            <span className="truncate font-medium">{title}</span>
            <span className="hidden shrink-0 text-soft sm:inline">{place}</span>
            <span className="ml-auto"><Time at={session.since} now={now} /></span>
          </span>
          <span className="block text-soft sm:hidden">{place}</span>
          <span className="line-clamp-1 break-all text-soft">
            {!session.open && 'Terminal closed. '}
            {label && <span className={session.state === 'waiting' ? 'text-amber' : ''}>{label}{text ? ': ' : ''}</span>}
            {text}
          </span>
        </button>
        <Button variant="ghost" size="icon" aria-expanded={open} aria-controls={details} aria-label={`Details of ${title}`} onClick={() => setOpen(!open)} className="mt-2 mr-2">
          <span aria-hidden className={`text-xl leading-none text-soft ${open ? 'rotate-180' : ''}`}>▾</span>
        </Button>
      </div>
      <p className="px-4 empty:hidden">{note}</p>
      {open && (
        <dl id={details} className="space-y-3 px-4 pb-4 text-[14px]">
          <Told label="You asked" text={session.asked} />
          <Told label="It said" text={session.said} />
          <Told label="Workspace" text={session.workspace} />
          <Told label="Branch" text={session.branch} />
          {!session.title && !session.asked && <p className="text-soft">This chat is outside your projects, so lgtm does not show what it is about.</p>}
        </dl>
      )}
    </li>
  );
}

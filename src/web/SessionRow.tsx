import { LocateFixed, Lock } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { isHere, type SessionLine } from './api.ts';
import { type Card, saysStatus, whereOf } from './board/cards.ts';
import { FindChat } from './FindChat.tsx';
import { IconButton } from './shell/IconButton.tsx';
import { Sheet } from './shell/Sheet.tsx';
import { StatusMark } from './shell/StatusMark.tsx';
import { WorkPicture } from './shell/WorkPicture.tsx';
import { ShowSessionTerminal } from './ShowTerminal.tsx';
import { ago, ALERT_TEXT } from './words.ts';
import { addressOf, canShow, PRIVATE, readable } from './work.ts';

export const Told = ({ label, text }: { label: string; text: string }) =>
  text ? (
    <div>
      <dt className="text-label text-soft">{label}</dt>
      <dd className="max-h-60 overflow-y-auto break-words whitespace-pre-wrap">{readable(text)}</dd>
    </div>
  ) : null;

export function Time({ at, now, className = 'text-soft' }: { at: number; now: number; className?: string }) {
  const date = new Date(at);
  return <time dateTime={date.toISOString()} title={date.toLocaleString('en-GB')} className={`shrink-0 text-small tabular-nums ${className}`}>{ago(at, now)}</time>;
}

/** Rare things in a row wait until you point at it, or until the keyboard gets there. They keep their place. On a narrow page they always show. */
export const WAITS = 'opacity-0 max-sm:opacity-100 group-focus-within:opacity-100 group-hover:opacity-100 pointer-coarse:opacity-100';
/** Makes a link or a button as big as the row or card it stands in. Trim its words in a span inside it: a trimmed link has its own edge, and then only the words can be pressed. The ring lies inside, because a card or a list cuts off what stands out. */
export const WHOLE = 'outline-none after:absolute after:inset-0 after:z-1 after:rounded-[inherit] after:-outline-offset-2 focus-visible:after:outline-2 focus-visible:after:outline-ring';

type OpensProps = { card: Card; className: string; label: string; children: ReactNode };

/** A task opens its page. A chat has none, so it opens a sheet with what was said. */
export function Opens({ card, className, label, children }: OpensProps) {
  const { item } = card;
  const [open, setOpen] = useState(false);
  if (item.kind === 'task') return <a href={addressOf(item.task)} aria-label={label} className={className}>{children}</a>;
  return (
    <>
      <button type="button" aria-haspopup="dialog" aria-expanded={open} aria-label={label} onClick={() => setOpen(true)} className={`cursor-pointer text-left ${className}`}>{children}</button>
      {open && <ChatSheet card={card} session={item.session} onClose={() => setOpen(false)} />}
    </>
  );
}

type FindProps = { card: Card; onFind: (key: string) => void; className?: string };
/** Shows where a card is on the canvas. It stands above the link that covers the whole row. */
export const FindIt = ({ card, onFind, className = '' }: FindProps) => (
  <IconButton name={`Find ${card.title}`} className={`z-10 text-soft hover:text-text ${className}`} onClick={() => onFind(card.key)}><LocateFixed aria-hidden /></IconButton>
);

type RowProps = { card: Card; now: number; rest?: string; onFind?: ((key: string) => void) | undefined };

/** One look for everything in a list: how it looks, what it is, in which project, and how long ago. */
export function WorkRow({ card, now, rest = '', onFind }: RowProps) {
  const { item, title, alert, status } = card;
  const says = saysStatus(card);
  return (
    <li data-row={card.key} data-needs={card.group === 'needsYou' || undefined} className={`group relative -mx-2 flex min-h-18 items-center gap-3 rounded-lg px-2 py-2 ${onFind ? 'hover:bg-raised' : 'hover:bg-panel'}`}>
      <WorkPicture card={card} size="small" />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-3">
          <p className="min-w-0 flex-1 font-medium"><Opens card={card} label={[title, whereOf(item), says ? status : '', rest, `${ago(item.at, now)} ago`].filter(Boolean).join(', ')} className={`block max-w-full ${WHOLE}`}>
            <span className={onFind ? 'line-clamp-2 break-words' : 'block truncate'}>{item.kind === 'session' && item.session.private && <Lock aria-hidden className="mr-1.5 inline size-3.5 align-[-2px]" />}{title}</span>
          </Opens></p>
          <Time at={item.at} now={now} className="text-dim" />
        </div>
        <p className={`text-label text-soft ${onFind ? '' : 'truncate'}`}>
          {whereOf(item)}{says && <span className={`ml-2 ${ALERT_TEXT[alert]}`}>{status}</span>}{rest && <span className={onFind ? 'block text-small' : 'ml-2 text-dim'}>{rest}</span>}
        </p>
      </div>
      {onFind && <FindIt card={card} onFind={onFind} className={`absolute right-0 bottom-1 bg-raised ${WAITS}`} />}
    </li>
  );
}

function ChatSheet({ card, session, onClose }: { card: Card; session: SessionLine; onClose: () => void }) {
  const { state, where, open, project, workspace, branch } = session;
  const waits = state === 'waiting';
  return (
    <Sheet title={card.title} onClose={onClose}>
      <div className="space-y-4">
        <StatusMark mark={card.mark} alert={card.alert} text={card.status} />
        {session.private ? <p className="text-soft">{PRIVATE}</p> : (
          <>
            <dl className="space-y-4">
              <Told label="You asked" text={session.asked} />
              <Told label="It said" text={session.said} />
            </dl>
            <p className="text-small break-words text-soft">{[...new Set([project, workspace, branch])].filter(Boolean).join(', ')}</p>
          </>
        )}
        {!isHere() && waits && <p>Answer it in the terminal on your computer.</p>}
        {isHere() && (!canShow(where)
          ? <div className="flex flex-wrap items-center gap-3"><FindChat session={session} /></div>
          : open ? <ShowSessionTerminal id={session.id} variant={waits ? 'default' : 'outline'} size="lg" /> : <p className="text-soft">Its terminal is closed.</p>)}
      </div>
    </Sheet>
  );
}

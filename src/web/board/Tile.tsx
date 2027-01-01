import { Lock } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button.tsx';
import { buttonOf } from '../home.ts';
import { Opens, Time, WHOLE } from '../SessionRow.tsx';
import { StatusMark } from '../shell/StatusMark.tsx';
import { WorkPicture } from '../shell/WorkPicture.tsx';
import { ago } from '../words.ts';
import { besideStatus, type Card, doingOf, isPrivate, whereOf } from './cards.ts';

type Props = { card: Card; now: number; held: string; className: string };

/**
 * One piece of work, as large as its area allows. Its own height decides what it shows: a tall one has the picture at the top,
 * a lower one has it at the left, and the lowest has no button. All of it is one link, and the button is the part of it you see.
 * Work that goes on without you asks for nothing, so it has none.
 */
export function Tile({ card, now, held, className }: Props) {
  const { item, title, status, mark, alert } = card;
  const button = buttonOf(card);
  const isTask = item.kind === 'task';
  const needs = card.group === 'needsYou';
  const about = (!needs && doingOf(card)) || besideStatus(card);
  return (
    <li data-row={card.key} data-needs={needs || undefined} className={`[container-type:size] ${className}`}>
      <article className="relative flex h-full overflow-hidden rounded-lg bg-raised transition-colors duration-(--fade) hover:bg-lift [@container(min-height:21rem)]:flex-col">
        {/* A chat has no page and no steps, so it has only its words. */}
        {isTask && (
          <>
            <div className="hidden min-h-0 flex-1 [@container(min-height:21rem)]:flex"><WorkPicture card={card} size="top" /></div>
            <div className="w-20 shrink-0 [@container(min-height:14.25rem)]:w-32 [@container(min-height:21rem)]:hidden"><WorkPicture card={card} size="side" /></div>
          </>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-1 overflow-hidden p-3 *:shrink-0 [@container(min-height:14.25rem)]:p-4 [@container(min-height:21rem)]:flex-none">
          <StatusMark mark={mark} alert={alert} text={status} />
          <h3 className="text-lead">
            <Opens card={card} label={[needs ? `${button}: ${title}` : title, whereOf(item), status, held, `${ago(item.at, now)} ago`].filter(Boolean).join(', ')} className={`block ${WHOLE}`}>
              <span className="-mt-1 line-clamp-2 pt-1 break-words">{isPrivate(item) && <Lock aria-hidden className="mr-1.5 inline size-3.5 align-[-2px]" />}{title}</span>
            </Opens>
          </h3>
          <p className="truncate text-small text-soft">{whereOf(item)}, <Time at={item.at} now={now} />{held && `, ${held}`}</p>
          <p className="line-clamp-1 text-label font-normal break-words text-soft [@container(min-height:14.25rem)]:line-clamp-3">{about}</p>
          {needs && <div aria-hidden className="mt-2 hidden [@container(min-height:14.25rem)]:block"><span className={buttonVariants({ className: 'h-9' })}>{button}</span></div>}
        </div>
      </article>
    </li>
  );
}

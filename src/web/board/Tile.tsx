import { buttonVariants } from '@/components/ui/button.tsx';
import { buttonOf } from '../home.ts';
import { Opens, Time, WHOLE } from '../SessionRow.tsx';
import { WorkPicture } from '../shell/WorkPicture.tsx';
import { ago } from '../words.ts';
import { besideStatus, type Card, doingOf, whereOf } from './cards.ts';
import { TitleWords, Words } from './Words.tsx';

type Props = { card: Card; now: number; held: string; className: string };

/**
 * One piece of work, as large as its area allows. Its own height decides what it shows: a tall one has the picture at the top,
 * a lower one has it at the left, and the lowest has no button. All of it is one link, and the button is the part of it you see.
 * Work that goes on without you asks for nothing, so it has none.
 */
export function Tile({ card, now, held, className }: Props) {
  const { item, title, status } = card;
  const button = buttonOf(card);
  const isTask = item.kind === 'task';
  const needs = card.group === 'needsYou';
  const label = [needs ? `${button}: ${title}` : title, whereOf(item), status, held, `${ago(item.at, now)} ago`].filter(Boolean).join(', ');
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
        <Words
          card={card}
          title={<Opens card={card} label={label} className={`block ${WHOLE}`}><TitleWords card={card} cut="line-clamp-2" /></Opens>}
          place={<p className="truncate text-small text-soft">{whereOf(item)}, <Time at={item.at} now={now} />{held && `, ${held}`}</p>}
          text={(!needs && doingOf(card)) || besideStatus(card)}
          cut="line-clamp-1 [@container(min-height:14.25rem)]:line-clamp-3"
        >
          {needs && <div aria-hidden className="mt-2 hidden [@container(min-height:14.25rem)]:block"><span className={buttonVariants({ className: 'h-9' })}>{button}</span></div>}
        </Words>
      </article>
    </li>
  );
}

import { buttonVariants } from '@/components/ui/button.tsx';
import { besideStatus, type Card, whereOf } from './board/cards.ts';
import { buttonOf } from './home.ts';
import { FindIt, Opens, Time, WHOLE } from './SessionRow.tsx';
import { WorkPicture } from './shell/WorkPicture.tsx';
import { ago, ALERT_TEXT } from './words.ts';

/** `held` says which tasks can't go on before this one is done. */
type Props = { card: Card; now: number; held: string; onFind?: ((key: string) => void) | undefined };

/** The one thing that comes first. All of it is one link, and the button is the part of it you see. */
export function NowCard({ card, now, held, onFind }: Props) {
  const { item, title, alert, status } = card;
  const button = buttonOf(card);
  return (
    <article data-now-card className="relative overflow-hidden rounded-xl bg-raised transition-[scale] duration-(--fade) motion-safe:has-[a:active]:scale-98 motion-safe:has-[button:active]:scale-98">
      <WorkPicture card={card} size="large" />
      <div className="space-y-3 p-4">
        <div>
          <div className="flex items-center justify-between gap-3">
            <p className="truncate text-label font-bold">{whereOf(item)}</p>
            <span className="flex items-center gap-1"><Time at={item.at} now={now} />{onFind && <FindIt card={card} onFind={onFind} className="relative -my-1.5 -mr-2" />}</span>
          </div>
          <h2 className="mt-1 line-clamp-2 text-lead break-words">{title}</h2>
          <p className="mt-1 line-clamp-2 break-words text-soft"><span className={`font-medium ${ALERT_TEXT[alert]}`}>{status}.</span> {besideStatus(card)}</p>
          {held && <p className="mt-1 text-small text-soft">{held}</p>}
        </div>
        <Opens card={card} label={`${button}: ${title}, ${whereOf(item)}, ${status}, ${ago(item.at, now)} ago`} className={buttonVariants({ size: 'lg', className: `w-full ${WHOLE} after:rounded-xl` })}>{button}</Opens>
      </div>
    </article>
  );
}

/** Work that goes on without you, with all its steps. */
export const AtWorkCard = ({ card, now }: { card: Card; now: number }) => (
  <article className="relative overflow-hidden rounded-xl bg-raised">
    <WorkPicture card={card} size="large" flow />
    <div className="p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="truncate text-label text-soft">{whereOf(card.item)}</p>
        <Time at={card.item.at} now={now} />
      </div>
      <h2 className="mt-1 text-lead"><Opens card={card} label={`${card.title}, ${whereOf(card.item)}, ${card.about}`} className={`${WHOLE} after:rounded-xl`}><span className="line-clamp-2 break-words">{card.title}</span></Opens></h2>
      <p className="mt-1 line-clamp-1 break-words text-soft">{card.about}</p>
    </div>
  </article>
);

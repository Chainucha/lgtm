import { buttonVariants } from '@/components/ui/button.tsx';
import type { Card } from './board/cards.ts';
import { buttonOf } from './home.ts';
import { FindIt, Opens, Time, WHOLE } from './SessionRow.tsx';
import { WorkPicture } from './shell/WorkPicture.tsx';
import { ago, ALERT_TEXT } from './words.ts';

/** `held` says which tasks can't go on before this one is done. */
type Props = { card: Card; now: number; held: string; loud?: boolean | undefined; onFind?: ((key: string) => void) | undefined };

/** The one thing that comes first. All of it is one link, and the button is the part of it you see. */
export function NowCard({ card, now, held, loud = true, onFind }: Props) {
  const { item, title, alert, status, about } = card;
  const button = buttonOf(card);
  return (
    <article data-now-card className="relative overflow-hidden rounded-xl bg-raised transition-[scale] duration-(--fade) motion-safe:has-[a:active]:scale-98 motion-safe:has-[button:active]:scale-98">
      <WorkPicture card={card} size="large" />
      <div className="space-y-3 p-4">
        <div>
          <div className="flex items-center justify-between gap-3">
            <p className="truncate text-label font-bold">{item.project}</p>
            <span className="flex items-center gap-1"><Time at={item.at} now={now} />{onFind && <FindIt card={card} onFind={onFind} className="relative -my-1.5 -mr-2" />}</span>
          </div>
          <h2 className="mt-1 line-clamp-2 text-lead break-words">{title}</h2>
          <p className="mt-1 line-clamp-2 break-words text-soft"><span className={`font-medium ${ALERT_TEXT[alert]}`}>{status}.</span> {about}</p>
          {held && <p className="mt-1 text-small text-soft">{held}</p>}
        </div>
        <Opens card={card} label={`${button}: ${title}, ${item.project}, ${status}, ${ago(item.at, now)} ago`} className={buttonVariants({ variant: loud ? 'default' : 'outline', size: 'lg', className: `w-full ${WHOLE} after:rounded-xl` })}>{button}</Opens>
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
        <p className="truncate text-label text-soft">{card.item.project}</p>
        <Time at={card.item.at} now={now} />
      </div>
      <h2 className="mt-1 line-clamp-2 text-lead break-words"><Opens card={card} label={`${card.title}, ${card.item.project}, ${card.about}`} className={`${WHOLE} after:rounded-xl`}>{card.title}</Opens></h2>
      <p className="mt-1 line-clamp-1 break-words text-soft">{card.about}</p>
    </div>
  </article>
);

import { Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { StatusMark } from '../shell/StatusMark.tsx';
import { type Card, isPrivate } from './cards.ts';

/** The space above the letters is for Thai vowels, which the cut-off would remove. */
export const TitleWords = ({ card, cut }: { card: Card; cut: string }) => (
  <span className={`-mt-1 pt-1 break-words ${cut}`}>
    {isPrivate(card.item) && <Lock aria-hidden className="mr-1.5 inline size-3.5 align-[-2px]" />}
    {card.title}
  </span>
);

/** `title` is what you press, `place` is where it belongs and how long ago, and `text` is cut off as `cut` says. */
type Props = { card: Card; title: ReactNode; place: ReactNode; text: string; cut: string; children?: ReactNode };

/** What stands beside or below the picture of a piece of work, on a tile and on a card of the canvas. The height of both decides how much room there is around it. */
export const Words = ({ card, title, place, text, cut, children }: Props) => (
  <div className="flex min-w-0 flex-1 flex-col gap-1 overflow-hidden p-3 *:shrink-0 [@container(min-height:14.25rem)]:p-4 [@container(min-height:21rem)]:flex-none">
    <StatusMark mark={card.mark} alert={card.alert} text={card.status} />
    <h3 className="text-lead">{title}</h3>
    {place}
    {text && <p data-about className={`text-label font-normal break-words text-soft ${cut}`}>{text}</p>}
    {children}
  </div>
);

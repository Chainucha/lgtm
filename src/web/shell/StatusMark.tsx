import { CircleCheck, CircleDot, CirclePause, Clock, Eye, GitMerge, type LucideIcon, MessageSquare, OctagonAlert, Unplug } from 'lucide-react';
import type { Alert } from '../../core/alert.ts';
import type { Mark } from '../board/cards.ts';
import { ALERT_TEXT } from '../words.ts';

const ICON: Record<Mark, LucideIcon | null> = {
  ready: Eye, asks: MessageSquare, merge: GitMerge, stopped: OctagonAlert, silent: Unplug, working: CircleDot, waiting: Clock, finished: CircleCheck, halfway: CirclePause, done: null,
};

/** A status in its colour. The words carry it, the icon and the colour only help. */
export function StatusMark({ mark, alert, text }: { mark: Mark; alert: Alert; text: string }) {
  const Icon = ICON[mark];
  const colour = alert !== 'grey' ? `${ALERT_TEXT[alert]} font-medium` : mark === 'finished' ? 'font-medium text-text' : mark === 'waiting' ? 'text-dim' : 'text-soft';
  return (
    <span className={`flex min-w-0 items-center gap-1.5 text-[13px] leading-[18px] ${colour}`}>
      {Icon && <Icon aria-hidden className="size-4 shrink-0" />}
      <span className="truncate">{text}</span>
    </span>
  );
}

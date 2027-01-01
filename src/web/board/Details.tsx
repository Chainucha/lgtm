import { Move, X } from 'lucide-react';
import { type RefObject, useRef } from 'react';
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover.tsx';
import { IconButton } from '../shell/IconButton.tsx';
import { StatusMark } from '../shell/StatusMark.tsx';
import { Steps } from '../shell/StepRow.tsx';
import { steppedOf } from '../shell/WorkPicture.tsx';
import { Time, Told } from '../SessionRow.tsx';
import { heardFrom } from '../words.ts';
import { agentsOfCard } from '../agents/agents.ts';
import { CardHelpers } from '../agents/ChatDrawing.tsx';
import { useSteady } from '../agents/useSteady.ts';
import { Attempts } from '../contest/Attempts.tsx';
import { attemptsLine, contestIn } from '../work.ts';
import { Actions } from './Actions.tsx';
import { besideStatus, type Card, isPrivate, whereOf } from './cards.ts';

type Props = { card: Card; now: number; anchor: RefObject<{ getBoundingClientRect: () => DOMRect }>; height: number; onClose: () => void; onClosed: () => void; onMove: () => void };

/** The width of the window without its edges, in px. */
const ROOM = 470;

/** The card, opened in its place with everything lgtm knows about it. */
export function Details({ card, now, anchor, height, onClose, onClosed, onMove }: Props) {
  const actions = useRef<HTMLDivElement>(null);
  const { view, gone, handlers } = useSteady(agentsOfCard(card));
  const { item, status, title, mark, alert } = card;
  const task = item.kind === 'task' ? item.task : null;
  const contest = task && contestIn(task);
  const session = item.kind === 'session' ? item.session : null;
  return (
    <Popover open onOpenChange={(open) => !open && onClose()}>
      <PopoverAnchor virtualRef={anchor} />
      <PopoverContent
        side="bottom"
        align="start"
        sideOffset={-height - 1}
        alignOffset={-1}
        collisionPadding={16}
        aria-label={title}
        {...handlers}
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          (actions.current?.querySelector<HTMLElement>('a, button') ?? (event.currentTarget as HTMLElement)).focus({ preventScroll: true });
        }}
        onCloseAutoFocus={(event) => (event.preventDefault(), onClosed())}
        className="details-in max-h-[min(40rem,var(--radix-popover-content-available-height))] w-lg max-w-[calc(100vw-2rem)] space-y-3 overflow-y-auto rounded-xl border-line bg-popover p-5 shadow-float data-[state=open]:animate-none"
      >
        <div className="flex items-center gap-2">
          <StatusMark mark={mark} alert={alert} text={status} />
          <Time at={item.at} now={now} className="text-soft" />
          <span className="-my-2 -mr-2 ml-auto flex">
            <IconButton name="Move" onClick={onMove}><Move aria-hidden /></IconButton>
            <IconButton name="Close" onClick={onClose}><X aria-hidden /></IconButton>
          </span>
        </div>
        <h2 className="text-title break-words">{title}</h2>
        {task && (
          <>
            {!(contest && card.about === attemptsLine(contest)) && <p className="break-words text-soft">{besideStatus(card)}</p>}
            {contest ? <Attempts contest={contest} /> : <Steps task={steppedOf(card)!} room={ROOM} />}
            <p className="text-small text-soft">
              {[`${whereOf(item)}, task ${task.id}, ${task.team}`, task.open && task.heardAt ? heardFrom(task.heardAt, now) : ''].filter(Boolean).join(', ')}
            </p>
          </>
        )}
        {session && (isPrivate(item) ? <p className="text-soft">{card.about}</p> : (
          <>
            <dl className="space-y-3">
              <Told label="You asked" text={session.asked} />
              <Told label="It said" text={session.said} />
            </dl>
            <p className="text-small break-words text-soft">{[item.project, session.workspace, session.branch].filter(Boolean).join(', ')}</p>
          </>
        ))}
        {view.live.map((block) => <CardHelpers key={block.key} block={block} now={now} gone={gone} />)}
        <div ref={actions} className="flex flex-wrap items-center gap-2 pt-1"><Actions card={card} /></div>
      </PopoverContent>
    </Popover>
  );
}

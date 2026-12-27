import { useEffect, useState } from 'react';
import { MAIN } from '../../core/loop.ts';
import { agentsOfCard, type Block } from '../agents/agents.ts';
import { ChatDrawing } from '../agents/ChatDrawing.tsx';
import { useSteady } from '../agents/useSteady.ts';
import type { Review, SessionLine, TaskLine } from '../api.ts';
import { type Card, cardsOf } from '../board/cards.ts';
import { PartsRow } from '../parts/PartsRow.tsx';
import { Time } from '../SessionRow.tsx';
import { BLOCK } from '../shell/Blocks.tsx';
import { StatusMark } from '../shell/StatusMark.tsx';
import { whoIs } from '../words.ts';
import { groupWork, readable } from '../work.ts';

type Props = {
  review: Review;
  tasks: TaskLine[];
  sessions: SessionLine[] | null;
  /** Why chats can be missing here. Then an empty page does not mean that nobody works. */
  missing: string[];
};

/** Who works on a task right now, what they do, and the helpers they started. */
export function AtWork({ review, tasks, sessions, missing }: Props) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  const card = cardsOf(groupWork(tasks, sessions ?? [], now)).find(({ key }) => key === `task ${review.id}`);
  return (
    <section aria-label="At work" className="space-y-4">
      {missing.map((text) => <p key={text} className="text-amber">{text}</p>)}
      {card && <Agents review={review} card={card} now={now} />}
      {review.parts.length > 0 && <PartsRow review={review} sessions={sessions} />}
    </section>
  );
}

function Agents({ review, card, now }: { review: Review; card: Card; now: number }) {
  const { view, gone, handlers } = useSteady(agentsOfCard(card));
  return (
    <div {...handlers} className="empty:hidden">
      {[...view.live, ...view.added].map((block) => (
        <div key={block.key} data-block={block.key}><ChatDrawing block={block} now={now} gone={gone} head={<Head block={block} steps={review.steps} now={now} />} /></div>
      ))}
    </div>
  );
}

/** The chat itself. Its words are cut, because its terminal has all of them. */
function Head({ block, steps, now }: { block: Block; steps: Review['steps']; now: number }) {
  const { session, alert, mark, status, at, unreadable } = block;
  const name = whoIs(steps.find((step) => step.name === session.step)?.who ?? MAIN);
  return (
    <div className={`${BLOCK} border-text px-4 py-3`}>
      <div className="flex items-center justify-between gap-3">
        <StatusMark mark={mark} alert={alert} text={status} />
        <Time at={at} now={now} />
      </div>
      <h3 className="mt-1 text-lead">{name}{session.doing && <span className="font-normal text-soft">, {session.doing.charAt(0).toLowerCase() + session.doing.slice(1)}</span>}</h3>
      {(session.asked || session.said) && (
        <dl className="mt-2 space-y-1 text-label">
          {session.asked && <Line label="You asked" text={session.asked} />}
          {session.said && <Line label="It said" text={session.said} />}
        </dl>
      )}
      {unreadable && <p className="mt-2 text-small text-soft">lgtm can't read all helpers of this chat.</p>}
    </div>
  );
}

const Line = ({ label, text }: { label: string; text: string }) => (
  <div className="flex gap-2"><dt className="shrink-0 text-soft">{label}</dt><dd className="line-clamp-2 min-w-0 break-words">{readable(text)}</dd></div>
);

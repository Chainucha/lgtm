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
  /** What a chat asks you stands above this already. */
  asks: boolean;
};

/** Who works on a task right now, what they do, and the helpers they started. */
export function AtWork({ review, tasks, sessions, missing, asks }: Props) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  const card = cardsOf(groupWork(tasks, sessions ?? [], now)).find(({ key }) => key === `task ${review.id}`);
  return (
    <section aria-label="At work" className="space-y-4 empty:hidden">
      {missing.map((text) => <p key={text} className="text-amber">{text}</p>)}
      {/* The agents of a swarm have a line each above this. */}
      {card && !review.agents && <Agents review={review} card={card} asks={asks} now={now} />}
      {review.parts.length > 0 && <PartsRow review={review} sessions={sessions} />}
    </section>
  );
}

function Agents({ review, card, asks, now }: { review: Review; card: Card; asks: boolean; now: number }) {
  const { view, gone, handlers } = useSteady(agentsOfCard(card));
  const blocks = [...view.live, ...view.added];
  if (!blocks.length) return null;
  const agent = whoIs(review.steps.find(({ state }) => state === 'now')?.who ?? MAIN);
  return (
    <div {...handlers}>
      {blocks.map((block) => (
        <div key={block.key} data-block={block.key}><ChatDrawing block={block} now={now} gone={gone} head={<Head block={block} agent={agent} asks={asks} now={now} />} /></div>
      ))}
    </div>
  );
}

/** The chat that started the others. What it asks you stands above the drawing already, and its terminal has all of its words. */
function Head({ block, agent, asks, now }: { block: Block; agent: string; asks: boolean; now: number }) {
  const { head, session, unreadable } = block;
  const own = head === session;
  const said = asks && own ? '' : head.said;
  return (
    <div className={`${BLOCK} border-text px-4 py-3`}>
      <div className="flex items-center justify-between gap-3">
        {own ? head.state !== 'waiting' && <StatusMark mark={block.mark} alert={block.alert} text={block.status} /> : <StatusMark mark="waiting" alert="grey" text={`Waits for ${agent}`} />}
        <span className="ml-auto"><Time at={own ? block.at : head.since} now={now} /></span>
      </div>
      <h3 className="mt-1 text-lead">{head.step ? agent : whoIs(MAIN)}{head.doing && <span className="font-normal text-soft">, {head.doing.charAt(0).toLowerCase() + head.doing.slice(1)}</span>}</h3>
      {(head.asked || said) && (
        <dl className="mt-2 space-y-1 text-label">
          {head.asked && <Line label="You asked" text={head.asked} />}
          {said && <Line label="It said" text={said} />}
        </dl>
      )}
      {unreadable && <p className="mt-2 text-small text-soft">lgtm can't read all helpers of this chat.</p>}
    </div>
  );
}

const Line = ({ label, text }: { label: string; text: string }) => (
  <div className="flex gap-2"><dt className="shrink-0 text-soft">{label}</dt><dd className="line-clamp-2 min-w-0 break-words">{readable(text)}</dd></div>
);

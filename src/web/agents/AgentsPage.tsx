import { Lock, SquareTerminal } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import type { Loaded, SessionLine, TaskLine } from '../api.ts';
import { type Card, cardsOf } from '../board/cards.ts';
import { ActButton } from '../components/ActButton.tsx';
import { FindChat } from '../FindChat.tsx';
import { Time } from '../SessionRow.tsx';
import { BLOCK, Folds } from '../shell/Blocks.tsx';
import { EmptyState, GhostCards } from '../shell/EmptyState.tsx';
import { Notice } from '../shell/Notice.tsx';
import { StatusMark } from '../shell/StatusMark.tsx';
import { useShow } from '../ShowTerminal.tsx';
import { count } from '../words.ts';
import { groupWork, missingChats, PRIVATE } from '../work.ts';
import { agentsOf, type AgentsView, type Block, nobodyWords } from './agents.ts';
import { ChatDrawing } from './ChatDrawing.tsx';
import { EARLIER_ID, useSteady } from './useSteady.ts';

const TASK_LINK = 'rounded-md underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring';

type Sessions = Loaded<SessionLine[]> & { outsideRead: boolean };

export function AgentsPage({ tasks, sessions }: { tasks: Loaded<TaskLine[]>; sessions: Sessions }) {
  if (!tasks.value && tasks.problem) return <EmptyState title="Nothing to show">{tasks.problem.message}</EmptyState>;
  if (!tasks.value || (!sessions.value && !sessions.problem)) return <GhostCards />;
  return <Agents tasks={tasks.value} chats={sessions.value ?? []} missing={tasks.problem ? [] : missingChats(sessions)} nobody={nobodyWords(!!sessions.problem, sessions.outsideRead)} />;
}

type Props = { tasks: TaskLine[]; chats: SessionLine[]; missing: string[]; nobody: string };

function Agents({ tasks, chats, missing, nobody }: Props) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);
  const next = useMemo(() => agentsOf(cardsOf(groupWork(tasks, chats, now)), missing, now), [tasks, chats, missing.join(), now]);
  const { view, gone, handlers } = useSteady(next);
  const { live, added, earlier } = view;
  const first = live.find(({ alert, session }) => alert === 'amber' && session.open)?.key;
  const blocks = (all: Block[]) => all.map((block) => <Folds key={block.key} gone={gone.has(block.key)}><ChatBlock block={block} now={now} gone={gone} loud={block.key === first} /></Folds>);
  return (
    <>
      {view.missing.map((text) => <Notice key={text} tone="amber">{text}</Notice>)}
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 pt-4 sm:px-6 sm:pt-6">
        <h1 className="sr-only">Agents</h1>
        <div {...handlers}>
        {!live.length && !added.length && (
          // The shapes behind the words hang down further than the words.
          <div className="min-h-88"><EmptyState title={nobody}>When Claude works in one of your projects, you see it here, with the helpers it starts.</EmptyState></div>
        )}
        {blocks(live)}
        {earlier.length > 0 && <Earlier cards={earlier} now={now} />}
        {blocks(added)}
        </div>
      </main>
    </>
  );
}

type BlockProps = { block: Block; now: number; gone: ReadonlySet<string>; loud: boolean };

const ChatBlock = ({ block, now, gone, loud }: BlockProps) => (
  <section aria-label={block.title} data-block={block.key} className="row-in mb-10">
    <ChatDrawing block={block} now={now} gone={gone} head={<ChatHead block={block} now={now} loud={loud} />} />
  </section>
);

function ChatHead({ block, now, loud }: Omit<BlockProps, 'gone'>) {
  const { title, task, session, alert, mark, status, at, place, unreadable, news, rows, over } = block;
  const { busy, show, note } = useShow('/api/sessions/show', { id: session.id });
  const secret = !place;
  return (
    <div className={`${BLOCK} ${alert === 'amber' ? 'border-amber' : alert === 'red' ? 'border-red' : 'border-input'} px-4 py-3`}>
      {/* The button comes after the title for the keyboard, and stands beside the status. On a phone it is a row of its own. */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div className="flex min-h-8 flex-wrap items-center gap-x-3">
          <StatusMark mark={mark} alert={alert} text={status} />
          {news > 0 && <span className="text-[13px] leading-[18px] text-dim">{count(news, 'more helper')} started</span>}
          {note}
        </div>
        <span className={`self-center ${session.open ? '' : 'sm:col-span-2'}`}><Time at={at} now={now} className="text-dim" /></span>
        <h2 className="col-span-full text-[17px] leading-[23px] font-medium break-words">
          <span className="line-clamp-2">
            {secret && <Lock aria-hidden className="mr-1.5 inline size-4 align-[-2px]" />}
            {task ? <a href={`#/task/${task.id}`} className={TASK_LINK}>{title}</a> : title}
          </span>
        </h2>
        <p className="col-span-full mt-0.5 text-[13px] leading-[18px] break-words text-dim">{secret ? PRIVATE : place}</p>
        {session.open && (
          <ActButton
            variant={loud ? 'default' : 'outline'}
            size="sm"
            busy={busy}
            aria-busy={busy}
            aria-label={`Show terminal of ${title}`}
            onClick={show}
            className={`max-sm:col-span-full max-sm:mt-3 max-sm:h-10 sm:col-start-3 sm:row-start-1 ${loud ? 'border border-transparent' : ''}`}
          >
            <SquareTerminal aria-hidden />Show terminal
          </ActButton>
        )}
        <div className="col-span-full mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 empty:hidden max-sm:[&_button]:h-10"><FindChat session={session} /></div>
      </div>
      {unreadable && <p className="mt-2 text-[13px] leading-[18px] text-soft">lgtm can't read {rows.length || over.length ? 'all helpers' : 'the helpers'} of this chat.</p>}
    </div>
  );
}

const Earlier = ({ cards, now }: { cards: AgentsView['earlier']; now: number }) => (
  <details className="mb-4">
    <summary id={EARLIER_ID} className="px-4 py-2 leading-[21px] font-bold">Worked in the last 24 hours, {cards.length}</summary>
    <ul className="pt-1">{cards.map((card) => <EarlierRow key={card.key} card={card} now={now} />)}</ul>
  </details>
);

const EarlierRow = ({ card: { item, title, mark, alert, status }, now }: { card: Card; now: number }) => (
  <li className="flex flex-wrap items-baseline gap-x-3 px-4 py-2 leading-[21px] sm:flex-nowrap">
    <span className="min-w-0 max-sm:flex-1 sm:w-52 sm:shrink-0"><StatusMark mark={mark} alert={alert} text={status} /></span>
    <span className="min-w-0 truncate max-sm:order-last max-sm:basis-full sm:flex-1">
      {item.kind === 'task' ? <a href={`#/task/${item.task.id}`} className={TASK_LINK}>{title}</a> : title}
      <span className="text-dim">, {item.project}</span>
    </span>
    <Time at={item.at} now={now} className="text-right text-dim sm:w-16" />
  </li>
);

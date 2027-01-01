import { Lock, SquareTerminal } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { isHere, type Loaded, type SessionLine, type TaskLine } from '../api.ts';
import { cardsOf, shortOf } from '../board/cards.ts';
import { ActButton } from '../components/ActButton.tsx';
import { FindChat } from '../FindChat.tsx';
import { Opens, Time, WHOLE, WorkRow } from '../SessionRow.tsx';
import { BLOCK, Folds } from '../shell/Blocks.tsx';
import { EmptyState, GhostCards } from '../shell/EmptyState.tsx';
import { Fold } from '../shell/Fold.tsx';
import { Notice } from '../shell/Notice.tsx';
import { StatusMark } from '../shell/StatusMark.tsx';
import { useShow } from '../ShowTerminal.tsx';
import { count } from '../words.ts';
import { groupWork, lineOf, missingChats, offersTerminal, PRIVATE } from '../work.ts';
import { agentsOf, type Block, howManyWords, nobodyWords } from './agents.ts';
import { ChatDrawing } from './ChatDrawing.tsx';
import { EARLIER_ID, useSteady } from './useSteady.ts';

const FRAME = { red: 'border-2 border-red', amber: 'border-2 border-amber', grey: 'border-input' };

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
  const first = live.find(({ alert, card, session }) => alert === 'amber' && offersTerminal(card.item, session))?.key;
  const blocks = (all: Block[]) => all.length > 0 && (
    <div className="grid items-start xl:grid-cols-2 xl:gap-x-8">
      {all.map((block) => <Folds key={block.key} gone={gone.has(block.key)}><ChatBlock block={block} now={now} gone={gone} loud={block.key === first} /></Folds>)}
    </div>
  );
  return (
    <>
      {view.missing.map((text) => <Notice key={text} tone="amber">{text}</Notice>)}
      {/* A block is as wide as its column, so the title of the page stands above its edge. */}
      <main className="mx-auto w-full max-w-132 flex-1 px-4 pt-4 pb-8 sm:px-6 sm:pt-6 xl:max-w-5xl">
        <h1 className="text-title">Agents</h1>
        <div {...handlers}>
          {live.length > 0 && <p className="mb-4 text-label text-soft tabular-nums">{howManyWords(live)}</p>}
          {!live.length && !added.length && (
            // The shapes behind the words hang down further than the words.
            <div className="min-h-88"><EmptyState title={nobody}>When Claude works in one of your projects, you see it here, with the helpers it starts.</EmptyState></div>
          )}
          {blocks(live)}
          {earlier.length > 0 && (
            <div className="mb-8 border-y border-faint">
              <Fold id={EARLIER_ID} title={`Worked in the last 24 hours, ${earlier.length}`}>
                {earlier.map((card) => <WorkRow key={card.key} card={card} now={now} rest={card.alert === 'grey' ? shortOf(card) : ''} />)}
              </Fold>
            </div>
          )}
          {blocks(added)}
        </div>
      </main>
    </>
  );
}

type BlockProps = { block: Block; now: number; gone: ReadonlySet<string>; loud: boolean };

const ChatBlock = ({ block, now, gone, loud }: BlockProps) => (
  <section aria-label={block.title} data-block={block.key} className="row-in mb-8 sm:mb-10">
    <ChatDrawing block={block} now={now} gone={gone} head={<ChatHead block={block} now={now} loud={loud} />} />
  </section>
);

function ChatHead({ block, now, loud }: Omit<BlockProps, 'gone'>) {
  const { card, title, session, alert, mark, status, at, place, unreadable, news, rows, over } = block;
  const { busy, show, note } = useShow('/api/sessions/show', { id: session.id });
  const secret = !place;
  const waits = session.state === 'waiting';
  const canShow = isHere() && offersTerminal(card.item, session);
  return (
    <div className={`${BLOCK} ${FRAME[alert]} relative px-4 py-3 hover:bg-lift`}>
      {/* The button comes after the title for the keyboard, and stands beside the status. On a phone it is a row of its own. */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 sm:grid-cols-[minmax(0,1fr)_auto_auto]">
        <div className="flex min-h-8 flex-wrap items-center gap-x-3">
          <StatusMark mark={mark} alert={alert} text={status} />
          {news > 0 && <span className="text-small text-soft">{count(news, 'more helper')} started</span>}
          {note}
        </div>
        <span className={`self-center ${canShow ? '' : 'sm:col-span-2'}`}><Time at={at} now={now} /></span>
        <h2 className="col-span-full text-lead">
          <Opens card={card} label={[title, place, status].filter(Boolean).join(', ')} className={WHOLE}>
            <span className="line-clamp-2 break-words">{secret && <Lock aria-hidden className="mr-1.5 inline size-4 align-[-2px]" />}{title}</span>
          </Opens>
        </h2>
        <p className="col-span-full mt-0.5 text-small break-words text-soft">{secret ? PRIVATE : place}</p>
        {waits && !secret && <p className="col-span-full mt-2 line-clamp-3 break-words">{lineOf(session).text}</p>}
        {waits && !isHere() && <p className="col-span-full mt-2 text-label text-soft">Answer it in the terminal on your computer.</p>}
        {canShow && (
          <ActButton
            variant={loud ? 'default' : 'outline'}
            size="sm"
            busy={busy}
            aria-busy={busy}
            aria-label={`Show terminal of ${title}`}
            onClick={show}
            className={`relative z-10 max-sm:col-span-full max-sm:mt-3 sm:col-start-3 sm:row-start-1 ${loud ? 'border border-transparent' : ''}`}
          >
            <SquareTerminal aria-hidden />Show terminal
          </ActButton>
        )}
        {isHere() && <div className="relative z-10 col-span-full mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 empty:hidden"><FindChat session={session} /></div>}
      </div>
      {unreadable && <p className="mt-2 text-small text-soft">lgtm can't read {rows.length || over.length ? 'all helpers' : 'the helpers'} of this chat.</p>}
    </div>
  );
}

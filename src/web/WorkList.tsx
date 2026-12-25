import { ArrowUp, ChevronDown } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { isHere, type Loaded, type SessionLine, type TaskLine, useOffline, useSlow } from './api.ts';
import { type Card, cardsOf, type Group } from './board/cards.ts';
import { graphOf, heldBy } from './graph/links.ts';
import { byProject, firstOf, settle, whereWords } from './home.ts';
import { AtWorkCard, NowCard } from './NowCard.tsx';
import { WorkRow } from './SessionRow.tsx';
import { HeaderTools } from './shell/HeaderTools.tsx';
import { PhoneMessages } from './shell/PhoneMessages.tsx';
import { useMedia } from './shell/useMedia.ts';
import { ShowAsList, ViewMenu } from './shell/ViewMenu.tsx';
import { count, timeOf } from './words.ts';
import { groupWork, keepOrder, START } from './work.ts';

type ByGroup = Record<Group, Card[]>;
/** So many rows leave the folds below in sight. */
const ROWS = 4;
/** A longer list than this stands under its projects. */
const PLAIN = 8;
const AT_WORK_SHOWN = 3;

/** While you may be about to tap, rows keep their place, because a tap must hit what you see. On a touch screen that is always, until you come back to the page. */
function useSteady(next: ByGroup, loaded: boolean) {
  const touch = useMedia('(pointer: coarse)');
  const [held, setHeld] = useState(false);
  const [, draw] = useReducer((n: number) => n + 1, 0);
  const last = useRef<ByGroup | null>(null);
  const before = touch || held ? last.current : null;
  const { shown, fresh } = settle(before && before.needsYou.map(({ key }) => key), next.needsYou);
  const keep = (group: Group) => (before ? keepOrder(before[group], next[group]) : next[group]);
  const groups: ByGroup = { needsYou: shown, finished: keep('finished'), working: keep('working'), older: keep('older') };
  useEffect(() => {
    // Late chats are not news.
    last.current = loaded ? groups : null;
  });
  const sortAgain = () => {
    last.current = null;
    draw();
  };
  useEffect(() => {
    const back = () => document.visibilityState === 'visible' && sortAgain();
    document.addEventListener('visibilitychange', back);
    return () => document.removeEventListener('visibilitychange', back);
  }, []);
  const hold = { onPointerEnter: () => setHeld(true), onPointerLeave: () => setHeld(false), onFocus: () => setHeld(true), onBlur: () => setHeld(false) };
  return { groups, fresh, sortAgain, hold };
}

type Props = { tasks: Loaded<TaskLine[]>; sessions: Loaded<SessionLine[]>; desk: boolean };

/** What needs you, and where. */
export function WorkList({ tasks, sessions, desk }: Props) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const offline = useOffline();
  const next = groupWork(tasks.value ?? [], sessions.value ?? [], now);
  const cards = cardsOf(next);
  const of = (group: Group) => cards.filter((card) => card.group === group);
  const loaded = !!tasks.value && (!!sessions.value || !!sessions.problem);
  const { groups, fresh, sortAgain, hold } = useSteady({ needsYou: of('needsYou'), finished: of('finished'), working: of('working'), older: of('older') }, loaded);
  const { needsYou, finished, working, older } = groups;
  const graph = useMemo(() => graphOf(tasks.value ?? []), [tasks.value]);
  if (!tasks.value) return <Main>{!tasks.problem && <Shapes />}</Main>;

  const held = (card: Card) => (card.item.kind === 'task' ? heldBy(graph, card.item.task.id).length : 0);
  const first = firstOf(needsYou, isHere());
  const needs = needsYou.length + fresh.length;
  const row = (card: Card) => <WorkRow key={card.key} card={card} now={now} rest={card.about} />;
  const quiet = !needs ? working.slice(0, AT_WORK_SHOWN) : [];
  const waiting = working.filter(({ mark }) => mark === 'waiting').length;
  const folded = working.slice(quiet.length);
  const tools = desk && <HeaderTools><ViewMenu><ShowAsList on /></ViewMenu></HeaderTools>;
  if (!cards.length) {
    return (
      <Main>
        {tools}
        {loaded && <><h1 className="text-headline">No work yet</h1><p className="text-soft">{START}</p></>}
        <PhoneMessages />
      </Main>
    );
  }
  return (
    <Main>
      {tools}
      <header className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h1 className="text-headline">
            {offline ? `At ${timeOf(tasks.at)}, ${needs ? count(needs, 'needed', 'needed') : 'nothing needed'} you`
              : needs ? <><span className={[...needsYou, ...fresh].some(({ alert }) => alert === 'red') ? 'text-red' : 'text-amber'}>{needs}</span> {needs === 1 ? 'needs' : 'need'} you</> : 'Nothing needs you'}
          </h1>
          <p className="truncate text-label text-soft tabular-nums">{needs ? whereWords([...needsYou, ...fresh]) : `Updated ${timeOf(tasks.at)}`}</p>
        </div>
        {/* It stands beside the sentence, so it pushes nothing down. */}
        {fresh.length > 0 && <Button variant="outline" className="h-11 rounded-full" onClick={sortAgain}><ArrowUp aria-hidden />{fresh.length} new</Button>}
      </header>
      <div className="space-y-8" {...hold}>
        {(first || quiet.length > 0) && (
          <div className="space-y-3">
            {first && <NowCard key={first.key} card={first} now={now} held={held(first)} />}
            {quiet.map((card) => <AtWorkCard key={card.key} card={card} now={now} />)}
            <Rows cards={needsYou.filter((card) => card !== first)} now={now} held={held} />
          </div>
        )}
        <div className="divide-y divide-faint border-y border-faint">
          {!working.length && <p className="flex h-12 items-center text-label text-soft">Nothing is at work</p>}
          {folded.length > 0 && <Fold title={`${working.length} at work, ${waiting ? `${waiting} waiting` : 'all moving'}`}>{folded.map(row)}</Fold>}
          {finished.length > 0 && <Fold title={`${finished.length} finished, not looked at yet`}>{finished.map(row)}</Fold>}
          {older.length > 0 && (
            <Fold title={`Older, ${older.length}${next.olderUnseen ? `, of which ${next.olderUnseen} not looked at yet` : ''}`}>{older.map(row)}</Fold>
          )}
          <PhoneMessages />
        </div>
      </div>
    </Main>
  );
}

function Rows({ cards, now, held }: { cards: Card[]; now: number; held: (card: Card) => number }) {
  const [all, setAll] = useState(false);
  const row = (card: Card) => {
    const waits = held(card);
    return <WorkRow key={card.key} card={card} now={now} rest={waits ? (waits === 1 ? '1 task waits for this' : `${waits} tasks wait for this`) : ''} />;
  };
  if (!cards.length) return null;
  if (all && cards.length > PLAIN) {
    return byProject(cards).map(([project, own]) => (
      <section key={project} className="pt-4">
        <h2 className="text-label font-bold">{project}</h2>
        <ul>{own.map(row)}</ul>
      </section>
    ));
  }
  const more = all ? 0 : cards.length - ROWS;
  return (
    <div>
      <ul>{(more > 0 ? cards.slice(0, ROWS) : cards).map(row)}</ul>
      {more > 0 && <Button variant="ghost" className="-ml-4 h-11 text-soft" onClick={() => setAll(true)}>Show {more} more</Button>}
    </div>
  );
}

const Fold = ({ title, children }: { title: string; children: ReactNode }) => (
  <details className="group/fold">
    <summary className="flex h-12 list-none items-center justify-between gap-3 text-label text-soft [&::-webkit-details-marker]:hidden"><span className="truncate">{title}</span><ChevronDown aria-hidden className="size-4 shrink-0 group-open/fold:rotate-180" /></summary>
    <ul className="pb-3">{children}</ul>
  </details>
);

/** The shapes of what will come. A short wait shows nothing. */
function Shapes() {
  if (!useSlow(true)) return null;
  return (
    <div role="status" className="space-y-6 motion-safe:animate-pulse">
      <span className="sr-only">Loading</span>
      <div aria-hidden className="space-y-3"><div className="h-7 w-40 rounded-md bg-panel" /><div className="h-4 w-56 rounded-md bg-panel" /></div>
      <div aria-hidden className="h-96 rounded-xl bg-panel" />
      <div aria-hidden className="space-y-6">{[0, 1, 2].map((one) => <div key={one} className="h-12 rounded-md bg-panel" />)}</div>
    </div>
  );
}

const Main = ({ children }: { children: ReactNode }) => <main className="mx-auto w-full max-w-160 flex-1 space-y-4 px-4 pt-4 pb-8 sm:pt-6">{children}</main>;

export const tabTitle = (needs: number) => (needs ? `${count(needs, 'needs', 'need')} you, lgtm` : 'lgtm');

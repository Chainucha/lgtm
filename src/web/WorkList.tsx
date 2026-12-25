import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type Loaded, Offline, type SessionLine, type TaskLine } from './api.ts';
import { Button } from '@/components/ui/button.tsx';
import { Loading } from './components/Loading.tsx';
import { type Card, cardsOf, wordsOf } from './board/cards.ts';
import { ListRow, SessionRow, WAITS, WHOLE_ROW } from './SessionRow.tsx';
import { ShowTaskTerminal } from './ShowTerminal.tsx';
import { ALERT_TEXT, count } from './words.ts';
import { groupWork, type Groups, type Item, keepOrder, titleOf } from './work.ts';

function TaskRow({ card, task, session, now }: { card: Card; task: TaskLine; session: SessionLine | null; now: number }) {
  const { word, rest } = wordsOf(card);
  return (
    <ListRow
      title={<a href={`#/task/${task.id}`} className={WHOLE_ROW}><span className="line-clamp-2">{task.title}</span></a>}
      place={`${task.project}, task ${task.id}`}
      line={<>{word && <span className={ALERT_TEXT[card.alert]}>{word} </span>}{rest}</>}
      at={task.changedAt}
      now={now}
      button={task.open && session?.open && <ShowTaskTerminal task={task.id} className={card.group === 'needsYou' ? '' : WAITS} />}
    />
  );
}

type RowsProps = { items: Item[]; cards: Map<string, Card>; now: number; limit?: number };

function Rows({ items, cards, now, limit = Infinity }: RowsProps) {
  const [all, setAll] = useState(false);
  const names = items.map((item) => (item.kind === 'session' ? `${item.project} ${titleOf(item.session)}` : ''));
  const shown = all ? items : items.slice(0, limit);
  return (
    <>
      <ul>
        {shown.map((item, i) =>
          item.kind === 'task'
            ? <TaskRow key={item.key} card={cards.get(item.key)!} task={item.task} session={item.session} now={now} />
            : <SessionRow key={item.key} session={item.session} now={now} twin={names.indexOf(names[i]!) !== names.lastIndexOf(names[i]!)} />,
        )}
      </ul>
      {shown.length < items.length && <Button variant="ghost" size="sm" className="ml-1" onClick={() => setAll(true)}>Show {items.length - shown.length} more</Button>}
    </>
  );
}

function Group({ title, items, limit, ...rest }: RowsProps & { title: string }) {
  if (!items.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="px-4 text-[15px] leading-[21px] font-bold">{title}</h2>
      <Rows items={items} {...rest} {...(limit !== undefined && { limit })} />
    </section>
  );
}

/** While you point at the list or move through it with the keyboard, rows keep their place. A click must hit what you see. */
function useSteady(next: Groups) {
  const [held, setHeld] = useState(false);
  const shown = useRef(next);
  const order = (name: 'needsYou' | 'finished' | 'working' | 'older') => (held ? keepOrder(shown.current[name], next[name]) : next[name]);
  const groups = { ...next, needsYou: order('needsYou'), finished: order('finished'), working: order('working'), older: order('older') };
  useEffect(() => {
    shown.current = groups;
  });
  const hold = {
    onPointerEnter: () => setHeld(true),
    onPointerLeave: () => setHeld(false),
    onFocus: () => setHeld(true),
    onBlur: () => setHeld(false),
  };
  return { groups, hold };
}

/** Says once that something new needs you, for people who hear the page. */
function useNews(needsYou: Item[]) {
  const known = useRef<Set<string> | null>(null);
  const [news, setNews] = useState('');
  const keys = needsYou.map(({ key }) => key).join('|');
  useEffect(() => {
    const fresh = known.current && needsYou.filter(({ key }) => !known.current!.has(key));
    known.current = new Set(needsYou.map(({ key }) => key));
    if (fresh?.length) setNews(fresh.map((item) => `${item.kind === 'task' ? item.task.title : titleOf(item.session)} needs you`).join('. '));
  }, [keys]);
  return news;
}

export function WorkList({ tasks, sessions }: { tasks: Loaded<TaskLine[]>; sessions: Loaded<SessionLine[]> }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const { groups, hold } = useSteady(groupWork(tasks.value ?? [], sessions.value ?? [], now));
  const { needsYou, finished, working, older, olderUnseen } = groups;
  const news = useNews(needsYou);
  const cards = new Map(cardsOf(groups).map((card) => [card.key, card]));
  const both = { cards, now };
  if (!tasks.value) return <Main>{!tasks.problem && <Loading />}</Main>;

  const orcaSilent = sessions.problem && !(sessions.problem instanceof Offline);
  const empty = !needsYou.length && !finished.length && !working.length && !older.length;
  return (
    <Main>
      <h1 className="sr-only">All work</h1>
      <p aria-live="polite" className="sr-only">{news}</p>
      {orcaSilent && <p className="text-amber">Orca does not answer, so you only see lgtm tasks. Is Orca open?</p>}
      {empty && (sessions.value || orcaSilent) && <p className="text-soft">No work yet. Open a terminal in Orca and start with Claude. Type /lgtm when you want proof at the end.</p>}
      {!empty && !needsYou.length && <p className="px-4 text-[20px] leading-[26px] font-bold">Nothing needs you right now.</p>}
      <div className="space-y-8" {...hold}>
        <Group title="Needs you" items={needsYou} {...both} />
        <Group title="Finished, not looked at yet" items={finished} {...both} limit={5} />
        <Group title="Working" items={working} {...both} limit={6} />
        {older.length > 0 && (
          <details>
            <summary className="px-4 leading-[21px] font-bold">
              Older, {older.length}{olderUnseen > 0 && `, of which ${olderUnseen} not looked at yet`}
            </summary>
            <div className="pt-2"><Rows items={older} {...both} /></div>
          </details>
        )}
      </div>
    </Main>
  );
}

const Main = ({ children }: { children: ReactNode }) => <main className="mx-auto w-full max-w-4xl flex-1 space-y-8 p-4 sm:p-6">{children}</main>;

export const tabTitle = (needs: number) => (needs ? `${count(needs, 'needs', 'need')} you, lgtm` : 'lgtm');

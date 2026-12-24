import { type ReactNode, useEffect, useRef, useState } from 'react';
import { type Loaded, Offline, type SessionLine, type TaskLine } from './api.ts';
import { Button } from '@/components/ui/button.tsx';
import { Loading } from './components/Loading.tsx';
import { SessionRow, Time } from './SessionRow.tsx';
import { ShowTaskTerminal } from './ShowTerminal.tsx';
import { ALERT_TEXT, count } from './words.ts';
import { groupWork, type Groups, type Item, keepOrder, titleOf } from './work.ts';

function TaskRow({ task, session, now }: { task: TaskLine; session: SessionLine | null; now: number }) {
  const asks = task.open && session?.state === 'waiting' && task.alert === 'grey';
  return (
    <li className="rounded-md border border-faint bg-panel focus-within:border-line hover:border-line">
      <div className="flex flex-wrap items-center gap-x-4 sm:flex-nowrap">
        <a href={`#/task/${task.id}`} className="min-w-0 flex-1 basis-60 rounded-md py-3 pr-4 pl-4 sm:pr-14 focus-visible:outline-2 focus-visible:outline-ring">
          <span className="flex items-baseline gap-3">
            <span className="line-clamp-2 font-medium break-words">{task.title}</span>
            <span className="hidden shrink-0 text-soft sm:inline">{task.project}, task {task.id}</span>
            <span className="ml-auto"><Time at={task.changedAt} now={now} /></span>
          </span>
          <span className="block text-soft sm:hidden">{task.project}, task {task.id}</span>
          <span className={`block break-words ${asks ? 'text-amber' : ALERT_TEXT[task.alert]}`}>{asks ? 'Your terminal waits for you in Orca' : task.now}</span>
        </a>
        {task.open && session?.open && <div className="px-4 pb-3 sm:py-3 sm:pl-0"><ShowTaskTerminal task={task.id} /></div>}
      </div>
    </li>
  );
}

type RowsProps = { items: Item[]; now: number; limit?: number };

function Rows({ items, now, limit = Infinity }: RowsProps) {
  const [all, setAll] = useState(false);
  const names = items.map((item) => (item.kind === 'session' ? `${item.project} ${titleOf(item.session)}` : ''));
  const shown = all ? items : items.slice(0, limit);
  return (
    <>
      <ul className="space-y-1">
        {shown.map((item, i) =>
          item.kind === 'task'
            ? <TaskRow key={item.key} task={item.task} session={item.session} now={now} />
            : <SessionRow key={item.key} session={item.session} now={now} twin={names.indexOf(names[i]!) !== names.lastIndexOf(names[i]!)} />,
        )}
      </ul>
      {shown.length < items.length && <Button variant="ghost" size="sm" onClick={() => setAll(true)}>Show {items.length - shown.length} more</Button>}
    </>
  );
}

function Group({ title, items, now, limit }: RowsProps & { title: string }) {
  if (!items.length) return null;
  return (
    <section className="space-y-2">
      <h2 className="font-medium text-soft">{title}</h2>
      <Rows items={items} now={now} {...(limit !== undefined && { limit })} />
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
  if (!tasks.value) return <Main>{!tasks.problem && <Loading />}</Main>;

  const orcaSilent = sessions.problem && !(sessions.problem instanceof Offline);
  const empty = !needsYou.length && !finished.length && !working.length && !older.length;
  return (
    <Main>
      <h1 className="sr-only">All work</h1>
      <p aria-live="polite" className="sr-only">{news}</p>
      {orcaSilent && <p className="text-amber">Orca does not answer, so you only see lgtm tasks. Is Orca open?</p>}
      {empty && (sessions.value || orcaSilent) && <p className="text-soft">No work yet. Open a terminal in Orca and start with Claude. Type /lgtm when you want proof at the end.</p>}
      {!empty && !needsYou.length && <p className="text-xl font-medium">Nothing needs you right now.</p>}
      <div className="space-y-8" {...hold}>
        <Group title="Needs you" items={needsYou} now={now} />
        <Group title="Finished, not looked at yet" items={finished} now={now} limit={5} />
        <Group title="Working" items={working} now={now} limit={6} />
        {older.length > 0 && (
          <details>
            <summary className="cursor-pointer rounded-md py-1 font-medium text-soft focus-visible:outline-2 focus-visible:outline-ring">
              Older, {older.length}{olderUnseen > 0 && `, of which ${olderUnseen} not looked at yet`}
            </summary>
            <div className="pt-2"><Rows items={older} now={now} /></div>
          </details>
        )}
      </div>
    </Main>
  );
}

const Main = ({ children }: { children: ReactNode }) => <main className="mx-auto w-full max-w-4xl flex-1 space-y-8 p-4 sm:p-6">{children}</main>;

export const tabTitle = (needs: number) => (needs ? `${count(needs, 'needs', 'need')} you, lgtm` : 'lgtm');

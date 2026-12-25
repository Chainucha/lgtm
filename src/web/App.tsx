import { useEffect, useState } from 'react';
import { Offline, OfflineContext, useSessions, useTasks } from './api.ts';
import { BoardPage } from './board/Board.tsx';
import { ReviewPage } from './review/ReviewPage.tsx';
import { tabTitle, WorkList } from './WorkList.tsx';
import { groupWork } from './work.ts';
import { timeOf } from './words.ts';

type Page = 'board' | 'list' | number;
const pageInAddress = (): Page => Number(/^#\/task\/(\d+)$/.exec(location.hash)?.[1] ?? 0) || (location.hash === '#/list' ? 'list' : 'board');
const PAGES = [{ page: 'board', name: 'Board', to: '#/' }, { page: 'list', name: 'List', to: '#/list' }] as const;

export function App() {
  const tasks = useTasks();
  const sessions = useSessions();
  const [open, setOpen] = useState(pageInAddress);
  useEffect(() => {
    const change = () => {
      setOpen(pageInAddress());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);

  const needs = groupWork(tasks.value ?? [], sessions.value ?? [], Date.now()).needsYou.length;
  useEffect(() => {
    document.title = tabTitle(needs);
  }, [needs]);

  const offline = tasks.problem instanceof Offline;
  const next = tasks.value?.filter((task) => task.id !== open && task.alert !== 'grey').sort((a, b) => Number(b.alert === 'red') - Number(a.alert === 'red') || a.changedAt - b.changedAt)[0];
  return (
    <OfflineContext value={offline}>
      <div className={`flex flex-col ${open === 'board' ? 'h-dvh' : 'min-h-screen'}`}>
        <header className="flex items-center gap-6 border-b border-faint bg-header px-4 py-3 sm:px-6">
          <a href="#/" className="rounded-md text-[26px] leading-tight font-bold text-wordmark focus-visible:outline-2 focus-visible:outline-ring">lgtm</a>
          <nav aria-label="Pages" className="flex gap-1">
            {PAGES.map(({ page, name, to }) => (
              <a key={page} href={to} aria-current={open === page ? 'page' : undefined} className="rounded-md px-3 py-1.5 font-medium text-soft hover:text-text focus-visible:outline-2 focus-visible:outline-ring aria-[current=page]:bg-secondary aria-[current=page]:text-text">{name}</a>
            ))}
          </nav>
        </header>
        {tasks.problem && (
          <p role="alert" className="border-b border-faint bg-panel px-4 py-3 text-red sm:px-6">
            {tasks.problem.message}{tasks.value && ` You see how it was at ${timeOf(tasks.at)}.`}
          </p>
        )}
        {open === 'board' && <BoardPage tasks={tasks} sessions={sessions} />}
        {open === 'list' && <WorkList tasks={tasks} sessions={sessions} />}
        {typeof open === 'number' && <ReviewPage key={open} id={open} changedAt={tasks.value?.find((task) => task.id === open)?.changedAt} next={next ?? null} />}
      </div>
    </OfflineContext>
  );
}

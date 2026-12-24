import { useEffect, useState } from 'react';
import { Offline, OfflineContext, useSessions, useTasks } from './api.ts';
import { ReviewPage } from './review/ReviewPage.tsx';
import { tabTitle, WorkList } from './WorkList.tsx';
import { groupWork } from './work.ts';
import { timeOf } from './words.ts';

const taskInAddress = () => Number(/^#\/task\/(\d+)$/.exec(location.hash)?.[1] ?? 0);

export function App() {
  const tasks = useTasks();
  const sessions = useSessions();
  const [open, setOpen] = useState(taskInAddress);
  useEffect(() => {
    const change = () => {
      setOpen(taskInAddress());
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
  const next = tasks.value?.filter((task) => task.id !== open && task.open && task.alert !== 'grey').sort((a, b) => Number(b.alert === 'red') - Number(a.alert === 'red') || a.changedAt - b.changedAt)[0];
  return (
    <OfflineContext value={offline}>
      <div className="flex min-h-screen flex-col">
        <header className="flex items-center gap-6 border-b border-faint bg-header px-4 py-3 sm:px-6">
          <a href="#/" className="rounded-md text-[26px] leading-tight font-bold text-wordmark focus-visible:outline-2 focus-visible:outline-ring">lgtm</a>
          {open > 0 && <a href="#/" className="rounded-md text-soft underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ring">All work</a>}
        </header>
        {tasks.problem && (
          <p role="alert" className="border-b border-faint bg-panel px-4 py-3 text-red sm:px-6">
            {tasks.problem.message}{tasks.value && ` You see how it was at ${timeOf(tasks.at)}.`}
          </p>
        )}
        {open > 0
          ? <ReviewPage key={open} id={open} changedAt={tasks.value?.find((task) => task.id === open)?.changedAt} next={next ?? null} />
          : <WorkList tasks={tasks} sessions={sessions} />}
      </div>
    </OfflineContext>
  );
}

import { useEffect, useState } from 'react';
import { useTasks } from './api.ts';
import { ReviewPage } from './review/ReviewPage.tsx';
import { TaskList } from './TaskList.tsx';

const taskInAddress = () => Number(/^#\/task\/(\d+)$/.exec(location.hash)?.[1] ?? 0);

export function App() {
  const { tasks, problem } = useTasks();
  const [open, setOpen] = useState(taskInAddress);
  useEffect(() => {
    const change = () => setOpen(taskInAddress());
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);

  return (
    <div className="flex min-h-screen flex-col">
      <header className="flex items-center gap-6 border-b border-faint bg-header px-6 py-3">
        <a href="#/" className="text-[26px] leading-tight font-bold text-wordmark">lgtm</a>
        {open > 0 && <a href="#/" className="text-soft underline-offset-4 hover:underline">All tasks</a>}
      </header>
      {problem && <p role="alert" className="border-b border-faint bg-panel px-6 py-3 text-red">{problem}</p>}
      {open > 0
        ? <ReviewPage key={open} id={open} changedAt={tasks?.find((task) => task.id === open)?.changedAt} />
        : <TaskList tasks={tasks} />}
    </div>
  );
}

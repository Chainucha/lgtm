import { useEffect, useState } from 'react';
import { Offline, OfflineContext, useSessions, useTasks } from './api.ts';
import { BoardPage } from './board/Board.tsx';
import { GraphPage } from './graph/GraphPage.tsx';
import { AppHeader } from './shell/AppHeader.tsx';
import { Notice } from './shell/Notice.tsx';
import { Toasts } from './shell/Toasts.tsx';
import { TooltipProvider } from '@/components/ui/tooltip.tsx';
import { TeamsPage } from './teams/TeamsPage.tsx';
import { LessonsPage } from './LessonsPage.tsx';
import { ReviewPage } from './review/ReviewPage.tsx';
import { tabTitle, WorkList } from './WorkList.tsx';
import { groupWork } from './work.ts';
import { timeOf } from './words.ts';

type Open = 'board' | 'list' | 'graph' | 'teams' | 'lessons' | number;
const CANVAS: Open[] = ['board', 'graph', 'teams'];
const pageInAddress = (): Open => Number(/^#\/task\/(\d+)$/.exec(location.hash)?.[1] ?? 0) || (location.hash === '#/list' ? 'list' : location.hash === '#/lessons' ? 'lessons' : /^#\/graph(\/|$)/.test(location.hash) ? 'graph' : /^#\/teams(\/|$)/.test(location.hash) ? 'teams' : 'board');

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

  const needsYou = groupWork(tasks.value ?? [], sessions.value ?? [], Date.now()).needsYou;
  const needs = needsYou.length;
  const alert = needsYou.some((item) => item.kind === 'task' && item.task.alert === 'red') ? 'red' : 'amber';
  useEffect(() => {
    document.title = tabTitle(needs);
  }, [needs]);

  const offline = tasks.problem instanceof Offline;
  const next = tasks.value?.filter((task) => task.id !== open && task.alert !== 'grey').sort((a, b) => Number(b.alert === 'red') - Number(a.alert === 'red') || a.changedAt - b.changedAt)[0];
  return (
    <OfflineContext value={offline}>
      <TooltipProvider delayDuration={400}>
      <Toasts>
      <div className={`flex flex-col ${CANVAS.includes(open) ? 'h-dvh overflow-hidden' : 'min-h-screen'}`}>
        <AppHeader page={typeof open === 'number' ? 'task' : open} needs={needs} alert={alert} />
        {tasks.problem && <Notice tone="red">{tasks.problem.message}{tasks.value && ` You see how it was at ${timeOf(tasks.at)}.`}</Notice>}
        {open === 'board' && !tasks.problem && sessions.problem && (
          <Notice tone="amber">{sessions.value ? `Orca does not answer. You see the chats as they were at ${timeOf(sessions.at)}. Is Orca open?` : 'Orca does not answer, so you only see lgtm tasks. Is Orca open?'}</Notice>
        )}
        {open === 'board' && <BoardPage tasks={tasks} sessions={sessions} />}
        {open === 'lessons' && <LessonsPage />}
        {open === 'teams' && <TeamsPage />}
        {open === 'graph' && <GraphPage tasks={tasks} sessions={sessions} />}
        {open === 'list' && <WorkList tasks={tasks} sessions={sessions} />}
        {typeof open === 'number' && <ReviewPage key={open} id={open} changedAt={tasks.value?.find((task) => task.id === open)?.changedAt} next={next ?? null} />}
      </div>
      </Toasts>
      </TooltipProvider>
    </OfflineContext>
  );
}

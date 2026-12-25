import { useEffect, useMemo, useState } from 'react';
import { Offline, OfflineContext, useKept, useSessions, useTasks } from './api.ts';
import { BoardPage } from './board/Board.tsx';
import { GraphPage } from './graph/GraphPage.tsx';
import { graphOf } from './graph/links.ts';
import { AppHeader, type Form, FORMS, type Page } from './shell/AppHeader.tsx';
import { Notice } from './shell/Notice.tsx';
import { Toasts } from './shell/Toasts.tsx';
import { useMedia } from './shell/useMedia.ts';
import { TooltipProvider } from '@/components/ui/tooltip.tsx';
import { TeamsPage } from './teams/TeamsPage.tsx';
import { LessonsPage } from './LessonsPage.tsx';
import { ReviewPage } from './review/ReviewPage.tsx';
import { tabTitle, WorkList } from './WorkList.tsx';
import { groupWork } from './work.ts';
import { timeOf } from './words.ts';

type Open = Exclude<Page, 'task'> | number;
const CANVAS: Open[] = ['board', 'graph', 'teams'];
/** Null when the address names no page, as when lgtm has just opened. */
const pageInAddress = (): Open | null => Number(/^#\/task\/(\d+)$/.exec(location.hash)?.[1] ?? 0) || (location.hash === '#/list' ? 'list' : location.hash === '#/lessons' ? 'lessons' : /^#\/graph(\/|$)/.test(location.hash) ? 'graph' : /^#\/teams(\/|$)/.test(location.hash) ? 'teams' : location.hash ? 'board' : null);
const isForm = (open: Open): open is Form => open in FORMS;

export function App() {
  const tasks = useTasks();
  const sessions = useSessions();
  const [address, setAddress] = useState(pageInAddress);
  useEffect(() => {
    const change = () => {
      setAddress(pageInAddress());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);

  const linked = useMemo(() => graphOf(tasks.value ?? []).links.length > 0, [tasks.value]);
  const first = useMedia('(max-width: 639px)') ? 'list' : 'board';
  const [kept, keepForm] = useKept<Form>('work.form', first);
  const form = kept === 'graph' && tasks.value && !linked ? first : kept;
  const open = address ?? form;
  const forms: Form[] = linked || open === 'graph' ? ['board', 'list', 'graph'] : ['board', 'list'];
  useEffect(() => {
    if (isForm(open)) keepForm(open);
  }, [open]);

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
        <AppHeader page={typeof open === 'number' ? 'task' : open} form={form} forms={forms} needs={needs} alert={alert} />
        {tasks.problem && <Notice tone="red">{tasks.problem.message}{tasks.value && ` You see how it was at ${timeOf(tasks.at)}.`}</Notice>}
        {open === 'board' && !tasks.problem && sessions.problem && (
          <Notice tone="amber">{sessions.at ? `Orca does not answer. You see its chats as they were at ${timeOf(sessions.at)}. Is Orca open?` : 'Orca does not answer, so its chats are missing here. Is Orca open?'}</Notice>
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

import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Offline, OfflineContext, useKept, useSessions, useTasks } from './api.ts';
import { graphOf } from './graph/links.ts';
import { atWorkIn, freshChats } from './agents/agents.ts';
import { AgentsPage } from './agents/AgentsPage.tsx';
import { Loading } from './components/Loading.tsx';
import { AppHeader } from './shell/AppHeader.tsx';
import { later } from './shell/later.tsx';
import { Notice } from './shell/Notice.tsx';
import { type Form, FORMS, type Page } from './shell/pages.ts';
import { TabBar } from './shell/TabBar.tsx';
import { Toasts } from './shell/Toasts.tsx';
import { useMedia } from './shell/useMedia.ts';
import { TooltipProvider } from '@/components/ui/tooltip.tsx';
import { LessonsPage } from './LessonsPage.tsx';
import { Queue } from './review/Queue.tsx';
import { ReviewPage } from './review/ReviewPage.tsx';
import { tabTitle, WorkList } from './WorkList.tsx';
import { chatOf, groupWork, type Item, missingChats, titleOf } from './work.ts';
import { timeOf } from './words.ts';

const BoardPage = later(() => import('./board/Board.tsx').then((file) => file.BoardPage));
const GraphPage = later(() => import('./graph/GraphPage.tsx').then((file) => file.GraphPage));
const TeamsPage = later(() => import('./teams/TeamsPage.tsx').then((file) => file.TeamsPage));

type Open = Exclude<Page, 'task'> | number;
const CANVAS: Open[] = ['board', 'graph', 'teams'];
/** Null when the address names no page, as when lgtm has just opened. */
const pageInAddress = (): Open | null => Number(/^#\/task\/(\d+)(\/parts)?$/.exec(location.hash)?.[1] ?? 0) || (location.hash === '#/list' ? 'list' : location.hash === '#/agents' ? 'agents' : location.hash === '#/lessons' ? 'lessons' : /^#\/graph(\/|$)/.test(location.hash) ? 'graph' : /^#\/teams(\/|$)/.test(location.hash) ? 'teams' : location.hash ? 'board' : null);
const partsInAddress = () => /^#\/task\/\d+\/parts$/.test(location.hash);
const isForm = (open: Open): open is Form => open in FORMS;

/** Says once that something new needs you, for people who hear the page. */
function useNews(needsYou: Item[], loaded: boolean) {
  const known = useRef<Set<string> | null>(null);
  const [news, setNews] = useState('');
  const keys = needsYou.map(({ key }) => key).join('|');
  useEffect(() => {
    if (!loaded) return;
    const fresh = known.current && needsYou.filter(({ key }) => !known.current!.has(key));
    known.current = new Set(needsYou.map(({ key }) => key));
    if (fresh?.length) setNews(fresh.map((item) => `${item.kind === 'task' ? item.task.title : titleOf(item.session)} needs you`).join('. '));
  }, [keys, loaded]);
  return news;
}

export function App() {
  const tasks = useTasks();
  const sessions = useSessions();
  const [address, setAddress] = useState(pageInAddress);
  const [inParts, setInParts] = useState(partsInAddress);
  useEffect(() => {
    let last = pageInAddress();
    const change = () => {
      const next = pageInAddress();
      setAddress(next);
      setInParts(partsInAddress());
      // The parts of a task open on its own page, and closing them must not lose your place.
      if (next !== last) window.scrollTo(0, 0);
      last = next;
    };
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  // A tap on a message while lgtm is open already.
  useEffect(() => {
    const go = ({ data }: MessageEvent<{ navigate: string }>) => void (location.hash = new URL(data.navigate).hash);
    navigator.serviceWorker?.addEventListener('message', go);
    return () => navigator.serviceWorker?.removeEventListener('message', go);
  }, []);

  const linked = useMemo(() => graphOf(tasks.value ?? []).links.length > 0, [tasks.value]);
  const desk = useMedia('(min-width: 1024px)');
  const roomy = useMedia('(min-width: 1280px)');
  const [kept, keepForm] = useKept<Form>('work.form', 'board');
  const form = kept === 'graph' && tasks.value && !linked ? 'board' : kept;
  const wanted = address ?? form;
  const open = !desk && isForm(wanted) ? 'list' : wanted;
  useEffect(() => {
    if (desk && isForm(open)) keepForm(open);
    const chosen = /^#\/graph\/(\d+)$/.exec(location.hash)?.[1];
    if (!desk && chosen) location.replace(`#/task/${chosen}`);
  }, [open, desk, address]);

  const needsYou = groupWork(tasks.value ?? [], sessions.value ?? [], Date.now()).needsYou;
  const needs = needsYou.length;
  const news = useNews(needsYou, !!tasks.value && (!!sessions.value || !!sessions.problem));
  const atWork = atWorkIn(groupWork(tasks.value ?? [], freshChats(sessions, Date.now()), Date.now()));
  const alert = needsYou.some((item) => item.kind === 'task' && item.task.alert === 'red') ? 'red' : 'amber';
  useEffect(() => {
    document.title = tabTitle(needs);
    // The icon on your Home Screen has the number of the last message until the page corrects it.
    if (tasks.value) navigator.setAppBadge?.(needs).catch(() => {});
  }, [needs, !tasks.value]);

  const page = typeof open === 'number' ? 'task' : open;
  const offline = tasks.problem instanceof Offline;
  const next = tasks.value?.filter((task) => task.id !== open && task.alert !== 'grey').sort((a, b) => Number(b.alert === 'red') - Number(a.alert === 'red') || a.changedAt - b.changedAt)[0];
  return (
    <OfflineContext value={offline}>
      <TooltipProvider delayDuration={400}>
      <Toasts>
      <div className={`flex flex-col pt-[env(safe-area-inset-top)] ${CANVAS.includes(open) || (desk && page === 'task') ? 'h-dvh overflow-hidden' : 'min-h-dvh'}`}>
        <AppHeader page={page} work={desk ? FORMS[form].to : '#/'} needs={needs} alert={alert} atWork={atWork} ordered={desk && (linked || open === 'graph')} />
        <p aria-live="polite" className="sr-only">{news}</p>
        {tasks.problem && <Notice tone="red">{tasks.problem.message}{tasks.value && ` You see how it was at ${timeOf(tasks.at)}.`}</Notice>}
        {(open === 'board' || open === 'list') && !tasks.problem && missingChats(sessions).map((text) => <Notice key={text} tone="amber">{text}</Notice>)}
        <Suspense fallback={<Loading />}>
          {open === 'board' && <BoardPage tasks={tasks} sessions={sessions} />}
          {open === 'teams' && <TeamsPage />}
          {open === 'graph' && <GraphPage tasks={tasks} sessions={sessions} />}
        </Suspense>
        {open === 'agents' && <AgentsPage tasks={tasks} sessions={sessions} />}
        {open === 'lessons' && <LessonsPage />}
        {open === 'list' && <WorkList tasks={tasks} sessions={sessions} desk={desk} />}
        {typeof open === 'number' && (
          <div className={desk ? 'flex min-h-0 flex-1' : 'contents'}>
            {roomy && !inParts && <Queue tasks={tasks.value ?? []} sessions={sessions.value ?? []} open={open} />}
            <ReviewPage key={open} id={open} changedAt={tasks.value?.find((task) => task.id === open)?.changedAt} next={next ?? null} tasks={tasks.value ?? []} chat={chatOf(sessions.value ?? [], open)} sessions={sessions.value} inParts={inParts} />
          </div>
        )}
        <TabBar page={page} needs={needs} alert={alert} />
      </div>
      </Toasts>
      </TooltipProvider>
    </OfflineContext>
  );
}

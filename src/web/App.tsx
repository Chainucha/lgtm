import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Offline, OfflineContext, type TaskLine, useKept, useSessions, useTasks } from './api.ts';
import { graphOf } from './graph/links.ts';
import { atWorkIn, freshChats } from './agents/agents.ts';
import { AgentsPage } from './agents/AgentsPage.tsx';
import { Choice } from './components/Choice.tsx';
import { ContestPage } from './contest/ContestPage.tsx';
import { Loading } from './components/Loading.tsx';
import { AppHeader } from './shell/AppHeader.tsx';
import { later } from './shell/later.tsx';
import { Notice } from './shell/Notice.tsx';
import { type Form, FORMS, type Page, type Quiet } from './shell/pages.ts';
import { Sidebar } from './shell/Sidebar.tsx';
import { TabBar } from './shell/TabBar.tsx';
import { Toasts } from './shell/Toasts.tsx';
import { useMedia } from './shell/useMedia.ts';
import { TooltipProvider } from '@/components/ui/tooltip.tsx';
import { LessonsPage } from './LessonsPage.tsx';
import { QueuePage } from './queue/QueuePage.tsx';
import { ReviewPage } from './review/ReviewPage.tsx';
import { tabTitle, WorkList } from './WorkList.tsx';
import { useLook } from './board/view.ts';
import { chatOf, contestIn, groupWork, idsOf, type Item, missingChats, titleOf } from './work.ts';
import { timeOf } from './words.ts';

const BoardPage = later(() => import('./board/Board.tsx').then((file) => file.BoardPage));
const DatabasePage = later(() => import('./database/DatabasePage.tsx').then((file) => file.DatabasePage));
const GraphPage = later(() => import('./graph/GraphPage.tsx').then((file) => file.GraphPage));
const SettingsPage = later(() => import('./settings/SettingsPage.tsx').then((file) => file.SettingsPage));
const StatisticsPage = later(() => import('./statistics/StatisticsPage.tsx').then((file) => file.StatisticsPage));
const TeamsPage = later(() => import('./teams/TeamsPage.tsx').then((file) => file.TeamsPage));

type Open = Exclude<Page, 'task'> | number;
const CANVAS: Open[] = ['board', 'graph', 'teams', 'settings'];
/** The number of the contest in the address. Any of its attempts names it. */
const inContest = (): number | null => Number(/^#\/contest\/(\d+)$/.exec(location.hash)?.[1] ?? 0) || null;
/** Null when the address names no page, as when lgtm has just opened. */
const pageInAddress = (): Open | null => Number(/^#\/task\/(\d+)(\/parts)?$/.exec(location.hash)?.[1] ?? 0) || (inContest() !== null ? 'contest' : location.hash === '#/list' ? 'list' : location.hash === '#/queue' ? 'queue' : location.hash === '#/agents' ? 'agents' : location.hash === '#/lessons' ? 'lessons' : location.hash === '#/database' ? 'database' : /^#\/statistics(\?|$)/.test(location.hash) ? 'statistics' : /^#\/graph(\/|$)/.test(location.hash) ? 'graph' : /^#\/teams(\/|$)/.test(location.hash) ? 'teams' : /^#\/settings(\/|$)/.test(location.hash) ? 'settings' : location.hash ? 'board' : null);
const partsInAddress = () => /^#\/task\/\d+\/parts$/.test(location.hash);
const isForm = (open: Open | Page): open is Form => open in FORMS;

/** An attempt has no line of its own before you picked one, and none at all when you picked another. */
const changedAtOf = (tasks: TaskLine[], id: number) =>
  tasks.find((task) => task.id === id && !contestIn(task))?.changedAt ?? tasks.flatMap(({ contest }) => contest?.attempts ?? []).find((one) => one.id === id)?.changedAt;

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
  const [contest, setContest] = useState(inContest);
  useEffect(() => {
    let last = pageInAddress();
    let lastContest = inContest();
    const change = () => {
      const next = pageInAddress();
      setAddress(next);
      setInParts(partsInAddress());
      const nextContest = inContest();
      setContest(nextContest);
      // The parts of a task open on its own page, and closing them must not lose your place.
      if (next !== last || nextContest !== lastContest) window.scrollTo(0, 0);
      last = next;
      lastContest = nextContest;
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
  const [listed, setListed] = useKept('work.listed', true);
  const [look] = useLook();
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
  const quiet: Quiet = {
    Queue: { n: tasks.value?.filter(({ queue }) => queue).length ?? 0, hidden: 'in the queue' },
    Agents: { n: atWorkIn(groupWork(tasks.value ?? [], freshChats(sessions, Date.now()), Date.now())), hidden: 'at work' },
  };
  const alert = needsYou.some((item) => item.kind === 'task' && item.task.alert === 'red') ? 'red' : 'amber';
  useEffect(() => {
    document.title = tabTitle(needs);
    // The icon on your Home Screen has the number of the last message until the page corrects it.
    if (tasks.value) navigator.setAppBadge?.(needs).catch(() => {});
  }, [needs, !tasks.value]);

  const page = typeof open === 'number' ? 'task' : open;
  const offline = tasks.problem instanceof Offline;
  /** The task or contest whose page is open. */
  const at = typeof open === 'number' ? open : contest;
  const isShown = (task: TaskLine) => at !== null && [task.id, ...idsOf(task)].includes(at);
  const next = tasks.value?.filter((task) => !isShown(task) && task.alert !== 'grey').sort((a, b) => Number(b.alert === 'red') - Number(a.alert === 'red') || a.changedAt - b.changedAt)[0];
  const showsList = roomy && listed;
  const forms: Form[] = [page === 'list' ? 'list' : 'board', 'graph'];
  const content = (
    <>
      {tasks.problem && <Notice tone="red">{tasks.problem.message}{tasks.value && ` You see how it was at ${timeOf(tasks.at)}.`}</Notice>}
      {isForm(open) && !tasks.problem && missingChats(sessions).map((text) => <Notice key={text} tone="amber">{text}</Notice>)}
      <Suspense fallback={<Loading />}>
        {open === 'board' && <BoardPage tasks={tasks} sessions={sessions} listed={showsList} />}
        {open === 'teams' && <TeamsPage />}
        {open === 'settings' && <SettingsPage />}
        {open === 'database' && <DatabasePage />}
        {open === 'statistics' && <StatisticsPage />}
        {open === 'graph' && <GraphPage tasks={tasks} sessions={sessions} listed={showsList} />}
      </Suspense>
      {open === 'queue' && <QueuePage tasks={tasks} />}
      {open === 'agents' && <AgentsPage tasks={tasks} sessions={sessions} />}
      {open === 'lessons' && <LessonsPage />}
      {open === 'list' && <WorkList tasks={tasks} sessions={sessions} desk={desk} />}
      {typeof open === 'number' && (
        <div className={desk ? 'flex min-h-0 flex-1' : 'contents'}>
          <ReviewPage key={open} id={open} changedAt={changedAtOf(tasks.value ?? [], open)} next={next ?? null} tasks={tasks.value ?? []} chat={chatOf(sessions.value ?? [], [open])} sessions={sessions.value} missing={tasks.problem ? [] : missingChats(sessions)} inParts={inParts} />
        </div>
      )}
      {open === 'contest' && contest !== null && (
        <div className={desk ? 'flex min-h-0 flex-1 flex-col' : 'contents'}>
          <ContestPage key={contest} id={contest} changedAt={tasks.value?.find((task) => task.contest?.attempts.some(({ id }) => id === contest))?.contest!.attempts.map(({ changedAt }) => changedAt).join()} next={next ?? null} desk={desk} />
        </div>
      )}
    </>
  );
  return (
    <OfflineContext value={offline}>
      <TooltipProvider delayDuration={400}>
      <Toasts>
      <p aria-live="polite" className="sr-only">{news}</p>
      {/* One tree for every width, so a page keeps its state when the window gets wider or a tablet turns. */}
      <div className={desk ? 'flex h-dvh overflow-hidden bg-frame' : `flex flex-col pt-[env(safe-area-inset-top)] ${CANVAS.includes(open) ? 'h-dvh overflow-hidden' : 'min-h-dvh'}`}>
        {desk
          ? <Sidebar page={page} pageHasAll={page === 'list' || (page === 'board' && look === 'importance')} work={FORMS[form].to} needs={needs} alert={alert} quiet={quiet} tasks={tasks.value ?? []} sessions={sessions.value ?? []} task={at} open={showsList} onOpen={roomy ? setListed : null} />
          : <AppHeader page={page} needs={needs} alert={alert} quiet={quiet} />}
        <div className={desk ? 'my-1.5 mr-1.5 flex min-w-0 flex-1 flex-col overflow-hidden rounded-lg border border-line bg-page' : 'contents'}>
          {/* The tools of a page. A task has them beside its tabs, and a page without any has no row. */}
          {desk && page !== 'task' && page !== 'contest' && (
            <div className="hidden h-11 shrink-0 items-center gap-2 border-b border-line px-3 has-[button]:flex">
              {isForm(page) && (linked || page === 'graph'
                ? <Choice label="Show work as" value={page} options={forms.map((value) => ({ value, text: FORMS[value].text }))} onChange={(to) => void (location.hash = FORMS[to].to)} />
                : <span className="px-1 text-label">{FORMS[page].text}</span>)}
              <div id="tools" className="ml-auto flex items-center gap-1" />
            </div>
          )}
          {/* With a key, every page begins at its top. */}
          <div key={page} className={desk ? `flex min-h-0 flex-1 flex-col ${page === 'task' || page === 'contest' || CANVAS.includes(open) ? 'overflow-hidden' : 'overflow-y-auto'}` : 'contents'}>{content}</div>
        </div>
        {!desk && <TabBar page={page} needs={needs} alert={alert} />}
      </div>
      </Toasts>
      </TooltipProvider>
    </OfflineContext>
  );
}

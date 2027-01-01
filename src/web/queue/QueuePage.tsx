import { ArrowDown, ArrowUp, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { type Loaded, messageOf, send, type TaskLine, useOffline } from '../api.ts';
import { Ask } from '../components/Ask.tsx';
import { StopWaiting } from '../graph/StopWaiting.tsx';
import { waitingOf } from '../graph/links.ts';
import { WHOLE } from '../SessionRow.tsx';
import { EmptyState, GhostCards } from '../shell/EmptyState.tsx';
import { IconButton } from '../shell/IconButton.tsx';
import { useToast } from '../shell/Toasts.tsx';
import { useRowMotion } from '../shell/useRowMotion.ts';
import { ago, count } from '../words.ts';
import { addressOf, contestIn } from '../work.ts';
import { movedBy, type ProjectQueue, type Queued, queuesOf, sortedBy } from './queue.ts';

type Tasks = Loaded<TaskLine[]> & { load: () => Promise<void> };

/** The tasks that wait until their project has room. You choose which of them goes first. */
export function QueuePage({ tasks: { value, problem, load } }: { tasks: Tasks }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  const title = useRef<HTMLHeadingElement>(null);
  if (!value) return problem ? <EmptyState title="Nothing to show">{problem.message}</EmptyState> : <GhostCards />;

  const queues = queuesOf(value);
  const byId = new Map(value.map((task) => [task.id, task]));
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 space-y-8 p-4 sm:p-6">
      <header className="space-y-1">
        <h1 ref={title} tabIndex={-1} className="text-title outline-none">Queue</h1>
        {queues.length > 0 && <p className="text-soft">These tasks wait until their project has room. lgtm starts them by itself, the first one first. A task that waits for another one lets the next one go before it.</p>}
      </header>
      {queues.map((queue) => <ProjectSection key={queue.project} {...queue} byId={byId} now={now} load={load} onGone={() => title.current?.focus()} />)}
      {!queues.length && <EmptyState title="The queue is empty">When a project has as many open tasks as you allow, a new task waits here and lgtm starts it by itself when there is room.</EmptyState>}
    </main>
  );
}

type SectionProps = ProjectQueue & {
  byId: ReadonlyMap<number, TaskLine>;
  now: number;
  load: () => Promise<void>;
  /** You removed a task, so the button that had the keyboard is gone. */
  onGone: () => void;
};

function ProjectSection({ project, open, limit, tasks, byId, now, load, onGone }: SectionProps) {
  const toast = useToast();
  /** The order you chose, until lgtm has saved it. */
  const [wanted, setWanted] = useState<number[] | null>(null);
  const [wrong, setWrong] = useState('');
  const [said, setSaid] = useState('');
  const [leaving, setLeaving] = useState<Queued | null>(null);
  const saving = useRef({ last: Promise.resolve(), n: 0 });
  const list = useRef<HTMLOListElement>(null);
  const pressed = useRef<HTMLElement | null>(null);
  const isGone = useRef(false);
  const shown = wanted ? sortedBy(tasks, wanted) : tasks;
  const ids = shown.map(({ id }) => id);
  useRowMotion(list, ids.map(String));
  // A row that moves in the page loses the keyboard. You may want to press the same button again.
  useLayoutEffect(() => {
    pressed.current?.focus();
    pressed.current = null;
  }, [ids.join()]);

  // Only when the question is off the page can something behind it get the keyboard.
  useEffect(() => {
    if (leaving || !isGone.current) return;
    isGone.current = false;
    onGone();
  }, [leaving]);

  function move(task: Queued, by: 1 | -1, button: HTMLElement) {
    const next = movedBy(ids, task.id, by);
    if (!next) return;
    pressed.current = button;
    setWanted(next);
    setSaid(`${task.title} is at place ${next.indexOf(task.id) + 1} now.`);
    const { current } = saving;
    current.n++;
    // One after the other, so that your last order is also the last one that arrives.
    current.last = current.last.then(async () => {
      try {
        await send('PUT', `/api/queue/${encodeURIComponent(project)}`, { tasks: next });
        setWrong('');
      } catch (error) {
        setWrong(messageOf(error));
      }
      if (current.n === 1) await load();
      if (--current.n === 0) setWanted(null);
    });
  }

  async function remove({ id }: Queued): Promise<string | null> {
    try {
      await send('DELETE', `/api/queue/tasks/${id}`);
    } catch (error) {
      return messageOf(error);
    }
    isGone.current = true;
    setLeaving(null);
    toast(`Task ${id} is removed from the queue.`);
    await load();
    return null;
  }

  return (
    <section aria-label={project}>
      <h2 className="text-label font-bold">{project}</h2>
      <p className="text-label text-soft">
        {count(open, 'task is open', 'tasks are open')}. {limit === null ? "lgtm can't read how many this project may have." : `This project may have ${limit}.`}{' '}
        <a href={`#/settings/${encodeURIComponent(project)}`} aria-label={`Change the limit of ${project}`} className="rounded-sm underline underline-offset-4 hover:text-text focus-visible:outline-2 focus-visible:outline-ring pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center">Change the limit</a>
      </p>
      {wrong && <p role="alert" className="mt-2 text-red">{wrong}</p>}
      <p role="status" className="sr-only">{said}</p>
      <ol ref={list} className="mt-3 space-y-3">
        {shown.map((task, i) => {
          const goesNext = shown.find((one) => !waitingOf(one, byId)) === task;
          return <Row key={task.id} task={task} place={i + 1} last={i === shown.length - 1} now={now} byId={byId} goesNext={goesNext} onMove={(by, button) => move(task, by, button)} onRemove={() => setLeaving(task)} />;
        })}
      </ol>
      {leaving && <Ask title={`Remove "${leaving.title}"?`} text={`Task ${leaving.id} then never starts. What you decided for it stays on its page.`} yes="Remove from the queue" onNo={() => setLeaving(null)} onYes={() => remove(leaving)} />}
    </section>
  );
}

type RowProps = { task: Queued; place: number; last: boolean; now: number; byId: ReadonlyMap<number, TaskLine>; goesNext: boolean; onMove: (by: 1 | -1, button: HTMLElement) => void; onRemove: () => void };

function Row({ task, place, last, now, byId, goesNext, onMove, onRemove }: RowProps) {
  const { id, title, team, queue, asks, after } = task;
  const offline = useOffline();
  const waiting = waitingOf(task, byId);
  const contest = contestIn(task);
  const gone = after.filter((one) => byId.get(one)?.state === 'abandoned');
  const long = ago(queue.since, now);
  // At the ends and while lgtm does not answer they keep the focus, so you can go on pressing.
  const mover = (by: 1 | -1, isEnd: boolean) => ({
    'aria-disabled': isEnd || offline || undefined,
    className: 'aria-disabled:cursor-default aria-disabled:opacity-50',
    onClick: ({ currentTarget }: { currentTarget: HTMLElement }) => void (isEnd || offline || onMove(by, currentTarget)),
  });
  return (
    <li data-row={id} className="relative flex flex-wrap items-start gap-x-4 gap-y-2 rounded-lg bg-raised p-4 hover:bg-lift">
      <span className="w-5 shrink-0 font-medium text-soft tabular-nums"><span className="sr-only">Place </span>{place}</span>
      <div className="min-w-0 flex-1 basis-56">
        <p className="font-medium break-words"><a href={addressOf(task)} className={WHOLE}>{title}</a></p>
        <p className="text-label text-soft">{contest && `Contest of ${contest.attempts.length} attempts, `}{team}, {long === 'now' ? 'just added' : `waits for ${long}`}</p>
        {asks && <p className="mt-1 text-label text-amber">It has a question for you.</p>}
        <p className={`mt-1 text-label break-words ${waiting?.never ? 'text-amber' : 'text-soft'}`}>
          {waiting?.never ? `${waiting.text}, so this task never starts.` : waiting ? (waiting.about ?? waiting.text) : goesNext ? 'Goes next, when there is room.' : 'Waits for room.'}
        </p>
        {gone.length > 0 && <div className="relative z-2 mt-2 space-y-2">{gone.map((other) => <StopWaiting key={other} task={id} other={other} />)}</div>}
      </div>
      <div className="relative z-2 ml-auto flex shrink-0 gap-1 pointer-coarse:-mt-2 pointer-coarse:-mb-2">
        <IconButton name={`Move up: ${title}`} {...mover(-1, place === 1)}><ArrowUp aria-hidden /></IconButton>
        <IconButton name={`Move down: ${title}`} {...mover(1, last)}><ArrowDown aria-hidden /></IconButton>
        <IconButton name={`Remove: ${title}`} aria-disabled={offline || undefined} className="aria-disabled:cursor-default aria-disabled:opacity-50" onClick={() => void (offline || onRemove())}><X aria-hidden /></IconButton>
      </div>
    </li>
  );
}

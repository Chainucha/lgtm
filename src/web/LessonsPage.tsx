import { useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Button } from '@/components/ui/button.tsx';
import type { LessonsAnswer } from '../server/adviser.ts';
import { isHere, messageOf, send, useRepeated } from './api.ts';
import { ShowReaderTerminal } from './ShowTerminal.tsx';
import { WAITS } from './SessionRow.tsx';
import { EmptyState, GhostCards } from './shell/EmptyState.tsx';
import { Fold } from './shell/Fold.tsx';
import { useToast } from './shell/Toasts.tsx';
import { count, givenLine } from './words.ts';

const EVERY_MS = 4_000;
type Lesson = LessonsAnswer['lessons'][number];

/** What earlier tasks taught. The next tasks get these, and you can take one out. */
export function LessonsPage() {
  const { value, problem, load } = useRepeated<LessonsAnswer>('/api/lessons', EVERY_MS);
  const toast = useToast();
  const [wrong, setWrong] = useState('');
  const [busy, setBusy] = useState(false);
  if (!value) return problem ? <EmptyState title="Nothing to show">{problem.message}</EmptyState> : <GhostCards />;

  const act = async (work: () => Promise<void>) => {
    try {
      await work();
      setWrong('');
    } catch (error) {
      setWrong(messageOf(error));
    }
    await load();
  };
  const choose = (id: number, state: 'in use' | 'rejected') => send('PUT', `/api/lessons/${id}`, { state });
  const reject = (id: number) => act(async () => {
    await choose(id, 'rejected');
    toast('The next tasks no longer get this lesson.', () => void act(() => choose(id, 'in use')));
  });
  const inUse = value.lessons.filter(({ state }) => state === 'in use');
  const rest = value.lessons.filter(({ state }) => state !== 'in use');
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 space-y-8 p-4 sm:p-6">
      <header className="space-y-1">
        <h1 className="text-title">Lessons</h1>
        <p className="text-soft">What went wrong or right in earlier tasks. Agents get the ones that fit their task.</p>
        {value.lessons.some(({ given }) => given) && <p className="text-small text-soft">The counts are a hint, not proof, because there are few tasks.</p>}
      </header>
      <Reading value={value} busy={busy} onRead={() => {
        setBusy(true);
        void act(() => send('POST', '/api/lessons/read')).then(() => setBusy(false));
      }} />
      {wrong && <p role="alert" className="text-red">{wrong}</p>}
      {[...Map.groupBy(inUse, ({ project }) => project)].map(([project, lessons]) => (
        <section key={project} aria-label={project}>
          <h2 className="text-label font-bold">{project}</h2>
          <ul className="mt-3 space-y-4">{lessons.map((lesson) => <Row key={lesson.id} lesson={lesson} button="Reject" onPress={() => reject(lesson.id)} />)}</ul>
        </section>
      ))}
      {rest.length > 0 && (
        <div className="border-y border-faint">
          <Fold title={`${count(rest.length, 'lesson')} no longer used`} className="space-y-4">{rest.map((lesson) => <Row key={lesson.id} lesson={lesson} {...(lesson.state === 'rejected' && { button: 'Use again', onPress: () => void act(() => choose(lesson.id, 'in use')) })} />)}</Fold>
        </div>
      )}
    </main>
  );
}

function Reading({ value: { now, waiting, untold, wiki, lessonsAfter, lessons }, busy, onRead }: { value: LessonsAnswer; busy: boolean; onRead: () => void }) {
  const some = waiting.length > 0;
  const works = now.kind === 'reading' || now.kind === 'writing';
  const said = now.kind === 'reading' ? 'The adviser reads the ended tasks. This takes a few minutes.'
    : now.kind === 'writing' ? 'The adviser brings your wiki up to date.'
    : some ? `${count(waiting.length, 'ended task')} had trouble and may teach something.`
    : untold ? `Your wiki doesn't have ${count(untold, 'change')} yet.`
    : lessons.length ? 'Every ended task with trouble has been read.' : 'No lessons yet. They come from ended tasks that failed a try, got a change request, or were abandoned.';
  return (
    <section aria-label="Reading ended tasks" className="flex flex-wrap items-center gap-4 rounded-lg bg-panel p-4">
      <div role="status" className="min-w-0 flex-1 basis-72 space-y-1">
        <p>{said}</p>
        {works && now.asksInTerminal && <p className="text-amber">It asks for a permission first.</p>}
        {works && now.asksInTerminal && isHere() && <ShowReaderTerminal />}
        {now.kind === 'failed' && <p className="text-amber">The last reading stopped. {now.why}.</p>}
        {some && !works && <p className="text-small text-soft">{lessonsAfter ? `By itself after ${lessonsAfter}.` : 'Only when you press the button, because it uses your Claude tokens.'}</p>}
      </div>
      {!works && (some || untold > 0) && <ActButton busy={busy} onClick={onRead}>{!some ? 'Update the wiki' : waiting.length === 1 ? 'Read it now' : 'Read them now'}</ActButton>}
      {!wiki && (
        <details className="basis-full text-small text-soft">
          <summary className="w-fit content-center hover:text-text pointer-coarse:min-h-11">Keep lessons in a wiki too</summary>
          <p className="mt-1">Name its folder in <a href="#/settings" className="rounded-sm underline underline-offset-4 hover:text-text focus-visible:outline-2 focus-visible:outline-ring">Settings</a>. Until then lessons stay in lgtm.</p>
        </details>
      )}
    </section>
  );
}

function Row({ lesson, button, onPress }: { lesson: Lesson; button?: string; onPress?: () => void }) {
  return (
    <li className="flex flex-wrap items-start gap-x-4 gap-y-3 group rounded-lg bg-raised p-4">
      <div className="min-w-0 flex-1 basis-72">
        <p className="break-words"><b className="font-bold">{lesson.kind === 'keep' ? 'Keep:' : 'Avoid:'}</b> {lesson.text}</p>
        {lesson.cause && <p className="mt-1 text-label break-words text-soft">{lesson.cause}</p>}
        <p className="mt-1 text-small text-soft">{lesson.isAlone ? `From task ${lesson.task}, which was removed` : <>From <a href={`#/task/${lesson.task}`} className="rounded-sm underline underline-offset-4 hover:text-text focus-visible:outline-2 focus-visible:outline-ring">task {lesson.task}</a></>}{lesson.shownBy && `, "${lesson.shownBy}"`}{lesson.state !== 'in use' && `. ${lesson.state === 'rejected' ? 'Rejected' : 'Out of date'}`}</p>
        {lesson.given && <p className="mt-1 text-small text-soft">{givenLine(lesson.given)}</p>}
      </div>
      {button && <Button variant="outline" size="sm" aria-label={`${button}: ${lesson.text}`} onClick={onPress} className={button === 'Reject' ? WAITS : ''}>{button}</Button>}
    </li>
  );
}

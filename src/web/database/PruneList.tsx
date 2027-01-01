import { type ReactNode, useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Button } from '@/components/ui/button.tsx';
import { PICTURES_KEPT_DAYS, UNUSED_DAYS } from '../../core/prune.ts';
import type { DatabaseAnswer, OldLesson, OldPictures, Pruned, PruneList as List } from '../../server/database.ts';
import { ask, messageOf, post } from '../api.ts';
import { TickBox } from '../settings/fields.tsx';
import { useToast } from '../shell/Toasts.tsx';
import { bytesText, count, dayOf, givenLine } from '../words.ts';
import { chosenOf, lessonKey, pictureKey, tickedAtFirst, tickedInNew, whatGoes } from './choose.ts';
import { Part } from './Part.tsx';

const LINK = 'rounded-sm underline underline-offset-4 hover:text-text focus-visible:outline-2 focus-visible:outline-ring';

/** The list stays as it came while you read it, and a new one comes only after you deleted something or when it was no longer right. */
export function PruneList({ first, wiki, load }: { first: List; wiki: boolean; load: () => Promise<void> }) {
  const toast = useToast();
  const [list, setList] = useState(first);
  const [ticked, setTicked] = useState(() => tickedAtFirst(first));
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');
  const chosen = chosenOf(list, ticked);
  const goes = whatGoes(chosen);
  const tick = (key: string) => (on: boolean) => setTicked((last) => {
    const next = new Set(last);
    if (on) next.add(key);
    else next.delete(key);
    return next;
  });
  const renew = async () => {
    const { prune } = (await (await ask('/api/database')).json()) as DatabaseAnswer;
    setList(prune);
    setTicked(tickedInNew(prune, list, ticked));
    void load();
  };
  const remove = async () => {
    setBusy(true);
    try {
      const { left } = (await (await ask('/api/database/prune', post(chosen))).json()) as Pruned;
      toast(left ? `Deleted ${goes}. Some files are busy in another program and go when lgtm starts again.` : `Deleted ${goes}.`);
      setWrong('');
    } catch (error) {
      setWrong(messageOf(error));
    }
    await renew().catch(() => {});
    setBusy(false);
  };
  const [useless, unused] = [list.lessons.filter((lesson) => !lesson.unused), list.lessons.filter((lesson) => lesson.unused)];
  return (
    <Part title="Clean up">
      <p className="text-soft">
        What probably nobody needs any more. lgtm deletes nothing by itself, and it makes a backup of the tasks and lessons first. Pictures are not in a backup.
        {wiki && ' Your Obsidian wiki stays as it is.'}
      </p>
      {wrong && <p role="alert" className="break-words text-red">{wrong}</p>}
      {!list.pictures.length && !list.lessons.length && <p className="rounded-lg bg-raised p-4">Nothing to clean up now.</p>}
      {list.pictures.length > 0 && (
        <Group title="Pictures" about={`Of tasks that ended over ${PICTURES_KEPT_DAYS} days ago. Everything else about these tasks stays.`}>
          {list.pictures.map((one) => <Pictures key={one.task} one={one} on={ticked.has(pictureKey(one.task))} onChange={tick(pictureKey(one.task))} />)}
        </Group>
      )}
      {useless.length > 0 && (
        <Group title="Lessons no longer used" about={`You rejected them, or a later task showed that they are out of date.${wiki ? ' Your wiki knows that already.' : ''}`}>
          {useless.map((lesson) => <Lesson key={lesson.id} lesson={lesson} on={ticked.has(lessonKey(lesson.id))} onChange={tick(lessonKey(lesson.id))} />)}
        </Group>
      )}
      {unused.length > 0 && (
        <Group title="Lessons that no task got lately" about={`No task got them for ${UNUSED_DAYS} days. They are still in use, so tick only what you don’t want any more.`}>
          {unused.map((lesson) => <Lesson key={lesson.id} lesson={lesson} on={ticked.has(lessonKey(lesson.id))} onChange={tick(lessonKey(lesson.id))} />)}
        </Group>
      )}
      {(list.pictures.length > 0 || list.lessons.length > 0) && (
        <div className="flex flex-wrap items-center gap-3">
          {goes ? <ActButton busy={busy} onClick={() => void remove()}>Delete {goes} for good</ActButton> : <p className="text-soft">Nothing is ticked.</p>}
          {goes && !busy && <Button variant="ghost" onClick={() => setTicked(new Set())}>Untick all</Button>}
        </div>
      )}
    </Part>
  );
}

const Group = ({ title, about, children }: { title: string; about: string; children: ReactNode }) => (
  <section aria-label={title} className="rounded-lg bg-raised p-4">
    <h3 className="font-medium">{title}</h3>
    <p className="text-small text-soft">{about}</p>
    <ul className="mt-2 divide-y divide-faint">{children}</ul>
  </section>
);

type RowProps = { on: boolean; onChange: (on: boolean) => void };

const Pictures = ({ one: { task, title, project, endedAt, pictures, bytes }, ...row }: RowProps & { one: OldPictures }) => (
  <li className="flex items-start gap-4 py-2">
    <TickBox {...row} className="flex-1">
      <span className="break-words">{title}</span>
      <span className="block text-small text-soft">{project}, ended on {dayOf(endedAt)}. {count(pictures, 'picture')}, {bytesText(bytes)}</span>
    </TickBox>
    <a href={`#/task/${task}`} className={`shrink-0 content-center text-small text-soft pointer-coarse:min-h-11 ${LINK}`}>Task {task}</a>
  </li>
);

const Lesson = ({ lesson: { kind, text, project, state, given }, ...row }: RowProps & { lesson: OldLesson }) => (
  <li className="py-2">
    <TickBox {...row} className="flex-1">
      <span className="break-words"><b className="font-bold">{kind === 'keep' ? 'Keep:' : 'Avoid:'}</b> {text}</span>
      <span className="block text-small text-soft">{[project, state === 'rejected' ? 'Rejected' : state === 'out of date' ? 'Out of date' : given ? '' : 'No task got it yet', given && givenLine(given)].filter(Boolean).join('. ')}</span>
    </TickBox>
  </li>
);

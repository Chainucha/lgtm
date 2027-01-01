import type { Lesson } from '../core/lesson.ts';
import { isLongOver, pruneReason } from '../core/prune.ts';
import { isOpen, NotAllowed, type Task } from '../core/task.ts';
import { createProofFiles, type Files } from '../folders/proof-files.ts';
import type { Backup } from '../store/backups.ts';
import type { Uses } from '../store/lessons.ts';
import type { Store } from '../store/store.ts';
import { FileChanged } from '../store/whole-file.ts';
import { type Copies, createRemoval } from './removal.ts';

const BACKUPS_SHOWN = 5;

/** The pictures of one task that ended long ago. */
export type OldPictures = { task: number; title: string; project: string; endedAt: number; pictures: number; bytes: number };
/** `unused` is a lesson in use that nobody got for long, so you have to choose it yourself. */
export type OldLesson = Pick<Lesson, 'id' | 'project' | 'kind' | 'text' | 'state' | 'at'> & { unused: boolean; given: Uses | null };
export type PruneList = { pictures: OldPictures[]; lessons: OldLesson[] };
/** What you saw and chose. */
export type Chosen = { pictures: Pick<OldPictures, 'task' | 'pictures'>[]; lessons: Pick<OldLesson, 'id' | 'state'>[] };
/** `left` tasks still have files, because another program keeps them busy. They go when lgtm starts again. */
export type Pruned = { pictures: number; lessons: number; left: number; backup: string };

export type DatabaseAnswer = {
  /** The folder with all of it. */
  home: string;
  /** In bytes. `database` is with its log, and `backups` with everything else in their folder. */
  size: { tasks: number; database: number; pictures: Files; proof: Files; backups: number };
  /** `last` are the newest ones, and `all` is how many lgtm made. It deletes none of them. */
  backups: { folder: string; last: Backup[]; all: number };
  prune: PruneList;
  wiki: boolean;
};

type Options = {
  home: string;
  store: Store;
  wiki: () => string | null;
  /** Something runs its checks now, so the disk has enough to do. */
  isChecking: () => boolean;
  worksOn: (task: number) => boolean;
  copies: Copies;
};
export type Database = ReturnType<typeof createDatabase>;

/** The page Database. Only you delete, and only there, so no command of lgtm leads here. */
export function createDatabase({ home, store, wiki, isChecking, worksOn, copies }: Options) {
  const files = createProofFiles(home);

  function backUp(failed: string): Backup {
    try {
      return store.backups.make();
    } catch (error) {
      throw new NotAllowed(`${failed} ${(error as Error).message}`);
    }
  }

  /** An attempt that ended long ago can still be looked at beside the ones that go on. */
  const isOver = (task: Task): boolean => !store.attemptsOf(task.id).some(isOpen);

  function oldPictures(now: number): OldPictures[] {
    return store.cleaning.ended().filter(({ task, at }) => isLongOver(at, now) && isOver(task)).flatMap(({ task: { id, title, project }, at }) => {
      try {
        const { pictures } = files.of(id);
        return pictures.files ? [{ task: id, title, project, endedAt: at, pictures: pictures.files, bytes: pictures.bytes }] : [];
      } catch {
        // A link stands in place of its folder, and nothing behind it belongs to lgtm.
        return [];
      }
    });
  }

  function oldLessons(now: number): OldLesson[] {
    const uses = store.lessons.uses();
    const use = { now, hasWiki: wiki() !== null, firstGiven: store.lessons.firstGiven(), started: store.lessons.started };
    return store.lessons.kept().flatMap((lesson) => {
      const reason = pruneReason(lesson, use);
      const { id, project, kind, text, state, at } = lesson;
      return reason ? [{ id, project, kind, text, state, at, unused: reason === 'unused', given: uses.get(id) ?? null }] : [];
    });
  }

  const listNow = (now = Date.now()): PruneList => ({ pictures: oldPictures(now), lessons: oldLessons(now) });

  /** What you chose must still be there exactly as you saw it. What came meanwhile was not chosen, so it stays. */
  function refuseOther(chosen: Chosen): void {
    const { pictures, lessons } = listNow();
    const isSame = chosen.pictures.every((one) => pictures.some(({ task, pictures: n }) => task === one.task && n === one.pictures))
      && chosen.lessons.every((one) => lessons.some(({ id, state }) => id === one.id && state === one.state));
    if (!isSame) throw new FileChanged('Something changed after you opened this list, so nothing was deleted. This is the new list');
  }

  /** Deletes the files of what the database gave up already, and says how many tasks still have some. Also after a start, when lgtm stopped in between. */
  function deleteFiles(): number {
    for (const one of store.cleaning.waiting()) {
      try {
        if (one.what === 'task' ? files.deleteAll(one.task) : files.deletePictures(one.task)) store.cleaning.finished(one);
      } catch (error) {
        console.error(`The files of task ${one.task} stay: ${(error as Error).message}`);
      }
    }
    return store.cleaning.waiting().length;
  }

  /** What was deleted is gone already, so a problem here must not say that it failed. */
  function cleanUp(): number {
    const left = deleteFiles();
    try {
      store.space.shrink(!isChecking());
    } catch (error) {
      console.error(`The database stays as large as it is: ${(error as Error).message}`);
    }
    return left;
  }

  const { removal, remove } = createRemoval({ store, files, copies, worksOn, backUp, cleanUp });

  return {
    read(): DatabaseAnswer {
      const all = store.backups.list();
      const { pictures, other } = files.all();
      const size = { tasks: store.space.tasks(), database: store.space.bytes(), pictures, proof: other, backups: store.backups.bytes() };
      return { home, size, backups: { folder: store.backups.folder, last: all.slice(0, BACKUPS_SHOWN), all: all.length }, prune: listNow(), wiki: wiki() !== null };
    },

    backup: (): Backup => backUp('lgtm could not make a backup.'),

    deleteFiles,
    removal,
    remove,

    /** Deletes what you chose from the list, for good. Nothing else can happen in between, because nothing here waits. */
    prune(chosen: Chosen): Pruned {
      if (!chosen.pictures.length && !chosen.lessons.length) throw new NotAllowed('You chose nothing, so nothing was deleted');
      refuseOther(chosen);
      const { name } = backUp('Nothing was deleted, because lgtm could not make a backup first.');
      const at = Date.now();
      store.inOneGo(() => {
        refuseOther(chosen);
        for (const { task } of chosen.pictures) store.cleaning.clearPictures(task, at);
        for (const { id } of chosen.lessons) store.lessons.drop(id);
      });
      const left = cleanUp();
      return { pictures: chosen.pictures.reduce((sum, one) => sum + one.pictures, 0), lessons: chosen.lessons.length, left, backup: name };
    },
  };
}

import { isDeepStrictEqual } from 'node:util';
import { isDecided } from '../core/contest.ts';
import { branchOf } from '../core/place.ts';
import { teamOf } from '../core/swarm.ts';
import { isOpen, NotAllowed, type Task } from '../core/task.ts';
import type { FoundCopy, OwnFile } from '../folders/copy.ts';
import type { ProofFiles } from '../folders/proof-files.ts';
import type { Backup } from '../store/backups.ts';
import type { Store } from '../store/store.ts';
import { FileChanged } from '../store/whole-file.ts';

const FILES_NAMED = 5;

/** A copy that may go, and the files that Git ignores and that only it has. */
export type CopyToGo = { folder: string; own: OwnFile[] };
/** What the question names, and what the page sends back with your yes. `others` are the copies of the other agents of a swarm that are still there. `after` are the tasks that come after this one and are still open. */
export type Removal = { lines: number; comments: number; pictures: number; files: number; copy: CopyToGo | null; others?: CopyToGo[]; after: number[] };
export type RemovalAnswer = Removal & { title: string; bytes: number; lessons: number; branch: string | null; otherBranches?: string[] };
export type Removed = { backup: string; left: boolean };

/** `of` gives the copy at the place of this task, while there is one. */
export type Copies = { of: (task: Task) => Promise<FoundCopy | null>; remove: (task: Task, agreed: OwnFile[]) => Promise<void>; hasBranch: (task: Task) => Promise<boolean> };

type Options = {
  store: Store;
  files: ProofFiles;
  copies: Copies;
  /** A step that you ended can still be at its checks, which write more proof. */
  worksOn: (task: number) => boolean;
  backUp: (failed: string) => Backup;
  /** Deletes the files of what is gone already, and says how many tasks still have some. */
  cleanUp: () => number;
};

/** Removes everything that lgtm knows about one task that ended. */
export function createRemoval({ store, files, copies, worksOn, backUp, cleanUp }: Options) {
  function refuse(task: Task): void {
    const { id } = task;
    if (isOpen(task)) throw new NotAllowed(`Task ${id} is still open, and only a task that ended can be removed`);
    if (!isDecided(store.attemptsOf(id))) throw new NotAllowed('You did not decide this contest yet. Pick an attempt or none first');
    if (worksOn(id)) throw new NotAllowed(`lgtm still ends its work on task ${id}. Try again in a moment`);
    const run = store.lessons.learning();
    if (run?.kind === 'running' && run.tasks.includes(id)) throw new NotAllowed(`The adviser ${run.stage === 'wiki' ? 'writes about' : 'reads'} task ${id} now. Try again when it is done`);
    const problem = files.problem(id);
    if (problem) throw new NotAllowed(problem);
  }

  /** The task, once for the place of each of its other agents. */
  const matesOf = (task: Task): Task[] => (teamOf(task)?.mates ?? []).map(({ place }) => ({ ...task, place }));
  async function othersOf(task: Task): Promise<{ others?: CopyToGo[] }> {
    const others: CopyToGo[] = [];
    for (const mate of matesOf(task)) others.push(...[await copyOf(mate)].filter((copy) => copy !== null));
    return others.length ? { others } : {};
  }

  async function copyOf(task: Task): Promise<CopyToGo | null> {
    let copy: FoundCopy | null;
    try {
      copy = await copies.of(task);
    } catch (error) {
      throw new NotAllowed(`lgtm can't tell whether the copy of task ${task.id} has unsaved work. ${(error as Error).message}`);
    }
    if (!copy) return null;
    const { folder, risk, unsaved, own } = copy;
    if (risk) throw new NotAllowed(risk);
    if (!unsaved.length) return { folder, own };
    const more = unsaved.length - FILES_NAMED;
    throw new NotAllowed(`${folder} has unsaved work: ${unsaved.slice(0, FILES_NAMED).join(', ')}${more > 0 ? ` and ${more} more` : ''}. Commit it or throw it away first`);
  }

  /** Without the copy, because only Git knows that, and it takes a moment. */
  function look(task: Task) {
    const { pictures, other } = files.of(task.id);
    const seen = { lines: store.history(task.id).length, comments: store.comments(task.id).length, pictures: pictures.files, files: other.files, after: store.cleaning.after(task.id).filter(isOpen).map(({ id }) => id) };
    return { seen, bytes: pictures.bytes + other.bytes };
  }

  function refuseOther(id: number, { copy: _, others: __, ...seen }: Removal): void {
    const task = store.task(id);
    refuse(task);
    if (!isDeepStrictEqual(look(task).seen, seen)) throw new FileChanged(`Something changed in task ${id} after you opened this, so nothing was deleted. Look at it once more`);
  }

  return {
    /** What goes and what stays, or why the task can't be removed. */
    async removal(id: number): Promise<RemovalAnswer> {
      const task = store.task(id);
      refuse(task);
      const [copy, others, hasBranch] = [await copyOf(task), await othersOf(task), await copies.hasBranch(task)];
      const otherBranches: string[] = [];
      for (const mate of matesOf(task)) if (mate.place.kind === 'copy' && (await copies.hasBranch(mate))) otherBranches.push(mate.place.branch);
      const { seen, bytes } = look(task);
      return { ...seen, copy, ...others, title: task.title, bytes, lessons: store.lessons.all().filter((lesson) => lesson.task === id).length, branch: hasBranch ? branchOf(id) : null, ...(otherBranches.length && { otherBranches }) };
    },

    /** For good, when everything is still as you saw it. */
    async remove(id: number, seen: Removal): Promise<Removed> {
      refuseOther(id, seen);
      const task = store.task(id);
      // You said yes to this copy and these files only, so one that came back meanwhile stays, and so does the task.
      if (!isDeepStrictEqual(await copyOf(task), seen.copy)) throw new FileChanged(`The copy of task ${id} changed after you opened this, so nothing was deleted. Look at it once more`);
      if (!isDeepStrictEqual((await othersOf(task)).others, seen.others)) throw new FileChanged(`A copy of another agent of task ${id} changed after you opened this, so nothing was deleted. Look at it once more`);
      refuseOther(id, seen);
      const { name } = backUp('Nothing was deleted, because lgtm could not make a backup first.');
      const gone: string[] = [];
      const mates = matesOf(task).map((mate) => ({ view: mate, copy: seen.others?.find(({ folder }) => folder === mate.place.folder) }));
      for (const { view, copy } of [...mates, { view: task, copy: seen.copy }]) {
        if (!copy) continue;
        try {
          await copies.remove(view, copy.own);
          gone.push(copy.folder);
        } catch (error) {
          throw new NotAllowed(`Task ${id} stays, because ${view === task ? 'its copy' : `the copy ${copy.folder}`} could not be deleted. ${(error as Error).message}`);
        }
      }
      try {
        store.inOneGo(() => {
          refuseOther(id, seen);
          store.cleaning.remove(id, Date.now());
        });
      } catch (error) {
        if (!gone.length) throw error;
        // Git takes a moment, and the task can change meanwhile.
        const isOther = error instanceof FileChanged;
        const why = `${isOther ? `Something changed in task ${id} while lgtm deleted its copy` : (error as Error).message}. The copy ${gone.join(' and the copy ')} is gone, and the task stayed. Look at it once more`;
        throw isOther ? new FileChanged(why) : new NotAllowed(why);
      }
      cleanUp();
      return { backup: name, left: store.cleaning.waiting().some(({ task: one }) => one === id) };
    },
  };
}

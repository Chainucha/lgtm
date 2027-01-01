import type { Place } from '../core/place.ts';
import { type Limits, nextInQueue } from '../core/schedule.ts';
import { isOpen, NotAllowed } from '../core/task.ts';
import type { Store } from '../store/store.ts';

type Options = {
  store: Store;
  limits: Limits;
  folderOf: (project: string) => string;
  choosePlace: (task: { id: number; projectFolder: string }) => Promise<Place>;
  /** Waits for the commands before it, because "lgtm start" chooses a folder and ports too. */
  oneAtATime: <T>(work: () => Promise<T>) => Promise<T>;
};

export type Queue = ReturnType<typeof createQueue>;

export function createQueue({ store, limits, folderOf, choosePlace, oneAtATime }: Options) {
  let busy = false;

  const nextOf = (project: string) => nextInQueue(project, store.tasksInPlay(), limits);

  /** The store looks once more whether there is room, so nothing here can pass the limit. */
  async function fill(project: string): Promise<void> {
    for (let next = nextOf(project); next; next = nextOf(project)) {
      store.letIn(next.id, await choosePlace({ id: next.id, projectFolder: folderOf(project) }));
    }
  }

  return {
    /** Gives the free room of each project to the first tasks of its queue. */
    async letIn(): Promise<void> {
      if (busy) return;
      const projects = new Set(store.openTasks().flatMap(({ project, state }) => (state.kind === 'queued' ? [project] : [])));
      busy = true;
      for (const project of projects) {
        try {
          if (nextOf(project)) await oneAtATime(() => fill(project));
        } catch (error) {
          // For example a project that is gone. The queues of the others go on.
          console.error(`The queue of ${project}: ${(error as Error).message}`);
        }
      }
      busy = false;
    },

    sort: (project: string, tasks: number[]) => store.sortQueue(project, tasks),

    /** Only from the queue. A task that started meanwhile has work, and this must not end it. */
    remove(id: number): void {
      const entry = store.attemptsOf(id).filter((one) => one.id === id || isOpen(one));
      if (entry.some(({ state }) => state.kind !== 'queued')) throw new NotAllowed(`Task ${id} left the queue already, so nothing changed`);
      store.recordAll(entry.map((one) => ({ id: one.id, event: { kind: 'abandoned', why: 'Removed from the queue' } })));
    },
  };
}

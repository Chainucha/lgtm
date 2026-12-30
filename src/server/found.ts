import type { FileChange } from '../core/changes.ts';
import { findRisky, type Found } from '../core/risky.ts';
import type { Task } from '../core/task.ts';
import type { Project } from '../store/files.ts';

type Options = {
  projectOf: (id: string) => Pick<Project, 'risky'>;
  changesSince: (folder: string, commit: string) => Promise<{ version: string; files: FileChange[] }>;
  changesBetween: (folder: string, from: string, to: string) => Promise<FileChange[]>;
};

export type FoundIn = ReturnType<typeof createFoundIn>;

export const createFoundIn = ({ projectOf, changesSince, changesBetween }: Options) =>
  /**
   * The risky changes of a task. Worked out from the code each time, so no worker can leave one out.
   * It reads the commit that your yes is for, because the folder can hold something else by then. Without a branch there is only the folder.
   */
  async (task: Task, commit: string | null): Promise<Found[]> => {
    const { risky = [] } = projectOf(task.project);
    if (!risky.length || !task.base) return [];
    const files = commit ? await changesBetween(task.place.folder, task.base, commit) : task.placeReady ? (await changesSince(task.place.folder, task.base)).files : [];
    return findRisky(risky, files, task.parts);
  };

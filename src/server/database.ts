import { NotAllowed } from '../core/task.ts';
import { createProofFiles, type Files } from '../folders/proof-files.ts';
import type { Backup } from '../store/backups.ts';
import type { Store } from '../store/store.ts';

const BACKUPS_SHOWN = 5;

export type DatabaseAnswer = {
  /** The folder with all of it. */
  home: string;
  /** In bytes. `database` is with its log, and `backups` with everything else in their folder. */
  size: { tasks: number; database: number; pictures: Files; proof: Files; backups: number };
  /** `last` are the newest ones, and `all` is how many lgtm made. It deletes none of them. */
  backups: { folder: string; last: Backup[]; all: number };
};

type Options = { home: string; store: Store };
export type Database = ReturnType<typeof createDatabase>;

/** The page Database. Only you delete, and only there, so no command of lgtm leads here. */
export function createDatabase({ home, store }: Options) {
  const files = createProofFiles(home);

  function backUp(failed: string): Backup {
    try {
      return store.backups.make();
    } catch (error) {
      throw new NotAllowed(`${failed} ${(error as Error).message}`);
    }
  }

  return {
    read(): DatabaseAnswer {
      const all = store.backups.list();
      const { pictures, other } = files.all();
      const size = { tasks: store.space.tasks(), database: store.space.bytes(), pictures, proof: other, backups: store.backups.bytes() };
      return { home, size, backups: { folder: store.backups.folder, last: all.slice(0, BACKUPS_SHOWN), all: all.length } };
    },

    backup: (): Backup => backUp('lgtm could not make a backup.'),
  };
}

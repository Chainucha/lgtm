import { NotAllowed } from '../core/task.ts';
import type { Backup } from '../store/backups.ts';
import type { Store } from '../store/store.ts';

const BACKUPS_SHOWN = 5;

export type DatabaseAnswer = {
  /** `last` are the newest ones, and `all` is how many lgtm made. It deletes none of them. */
  backups: { folder: string; last: Backup[]; all: number };
};

type Options = { store: Store };
export type Database = ReturnType<typeof createDatabase>;

/** The page Database. Only you delete, and only there, so no command of lgtm leads here. */
export function createDatabase({ store }: Options) {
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
      return { backups: { folder: store.backups.folder, last: all.slice(0, BACKUPS_SHOWN), all: all.length } };
    },

    backup: (): Backup => backUp('lgtm could not make a backup.'),
  };
}

import { statSync } from 'node:fs';
import type { DatabaseSync } from 'node:sqlite';

/** SQLite keeps the room of deleted rows for new ones. Writing the whole file again is worth it only when more than this part of it is empty. */
const MOST_EMPTY = 0.25;

const bytesOf = (file: string) => statSync(file, { throwIfNoEntry: false })?.size ?? 0;

export function createSpace(db: DatabaseSync, file: string) {
  const number = (pragma: string) => Object.values(db.prepare(`PRAGMA ${pragma}`).get()!)[0] as number;
  const tasks = db.prepare('SELECT count(*) AS n FROM tasks');
  return {
    /** What the database takes now, with its log of the newest changes. */
    bytes: (): number => bytesOf(file) + bytesOf(`${file}-wal`),
    tasks: () => tasks.get()!.n as number,

    /** Gives back the room of what was deleted. `mayRewrite` is false while something else needs the disk. */
    shrink(mayRewrite: boolean): void {
      if (mayRewrite && number('freelist_count') > number('page_count') * MOST_EMPTY) db.exec('VACUUM');
      db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    },
  };
}

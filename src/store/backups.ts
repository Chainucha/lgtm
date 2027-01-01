import { randomUUID } from 'node:crypto';
import { closeSync, type Dirent, existsSync, fsyncSync, mkdirSync, openSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** A copy of the database as it was at that time. It has no pictures and no logs. */
export type Backup = { name: string; at: number; bytes: number };

/** Only these are backups that lgtm made. Whatever else is in the folder belongs to somebody else. */
const NAME = /^lgtm-\d{4}-\d\d-\d\d-\d{6}(-\d+)?\.db$/;

function nameFor(folder: string, at: number): string {
  const two = (n: number) => String(n).padStart(2, '0');
  const time = new Date(at);
  const day = [time.getFullYear(), two(time.getMonth() + 1), two(time.getDate())].join('-');
  const base = `lgtm-${day}-${[time.getHours(), time.getMinutes(), time.getSeconds()].map(two).join('')}`;
  let name = `${base}.db`;
  for (let n = 2; existsSync(join(folder, name)); n++) name = `${base}-${n}.db`;
  return name;
}

const countTasks = (db: DatabaseSync) => db.prepare('SELECT count(*) AS n FROM tasks').get()!.n as number;

/** Reads the copy from the start to the end, because one that can't be opened later is no backup. */
function check(file: string, tasks: number): void {
  const copy = new DatabaseSync(file, { readOnly: true });
  try {
    const [found] = copy.prepare('PRAGMA quick_check(1)').all();
    if (found?.quick_check !== 'ok') throw new Error(`The copy is damaged: ${found?.quick_check}`);
    if (countTasks(copy) !== tasks) throw new Error('The copy does not have all tasks');
  } finally {
    copy.close();
  }
}

export function createBackups(db: DatabaseSync, folder: string) {
  const read = (name: string): Backup => {
    const { mtimeMs, size } = statSync(join(folder, name));
    return { name, at: mtimeMs, bytes: size };
  };
  /** Without a folder there are none. Making one says what is wrong with it. */
  const filesIn = (): Dirent[] => (statSync(folder, { throwIfNoEntry: false })?.isDirectory() ? readdirSync(folder, { withFileTypes: true }).filter((one) => one.isFile()) : []);

  return {
    folder,

    /** It has another name until all of it is written and checked, so a half one never looks like a backup. */
    make(at = Date.now()): Backup {
      mkdirSync(folder, { recursive: true });
      const unfinished = join(folder, `${randomUUID()}.unfinished`);
      try {
        db.prepare('VACUUM INTO ?').run(unfinished);
        check(unfinished, countTasks(db));
        // Something may be deleted right after this, so it must be on the disk itself.
        const open = openSync(unfinished, 'r+');
        try {
          fsyncSync(open);
        } finally {
          closeSync(open);
        }
        const name = nameFor(folder, at);
        renameSync(unfinished, join(folder, name));
        return read(name);
      } finally {
        rmSync(unfinished, { force: true });
      }
    },

    /** All that is in the folder, also what lgtm did not make. */
    bytes: (): number => filesIn().reduce((sum, { name }) => sum + read(name).bytes, 0),

    /** The newest first. */
    list: (): Backup[] => filesIn().flatMap(({ name }) => (NAME.test(name) ? [read(name)] : [])).sort((a, b) => b.at - a.at),
  };
}

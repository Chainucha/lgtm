import type { DatabaseSync } from 'node:sqlite';
import { isOpen, type Task } from '../core/task.ts';

/**
 * What you deleted, by the number of its task. The rows go first and the files after them, so lgtm can stop in between. With `waits` the files are still to go.
 * For `pictures` the row stays, because the page of the task says when they were deleted. For `task` it goes with the last file.
 */
export const CLEARED_SCHEMA = `CREATE TABLE cleared (
     task_id INTEGER PRIMARY KEY,
     what TEXT NOT NULL CHECK (what IN ('pictures', 'task')),
     at INTEGER NOT NULL,
     waits INTEGER NOT NULL DEFAULT 1
   ) STRICT;`;

export type Cleared = { task: number; what: 'pictures' | 'task' };

type Options = {
  parse: (row: Record<string, unknown>) => Task;
  saveBody: (task: Task) => void;
  /** With a line in its history, because it can go on now. */
  unlink: (task: Task, from: number, at: number) => void;
  /** Keeps the counts of the lessons that the task got. */
  letGoOfLessons: (task: number) => void;
};

/** Every function here that changes something needs a transaction that the caller has open. */
export function createCleaning(db: DatabaseSync, { parse, saveBody, unlink, letGoOfLessons }: Options) {
  const ended = db.prepare('SELECT t.body, max(h.at) AS at FROM tasks t JOIN history h ON h.task_id = t.id WHERE t.open = 0 GROUP BY t.id ORDER BY t.id');
  const clear = db.prepare('INSERT INTO cleared (task_id, what, at) VALUES (?, ?, ?) ON CONFLICT (task_id) DO UPDATE SET what = excluded.what, at = excluded.at, waits = 1');
  const waiting = db.prepare(`SELECT task_id AS task, what FROM cleared c WHERE waits = 1
    AND iif(what = 'task', NOT EXISTS (SELECT 1 FROM tasks t WHERE t.id = c.task_id), EXISTS (SELECT 1 FROM tasks t WHERE t.id = c.task_id AND t.open = 0)) ORDER BY task_id`);
  const finished = db.prepare("UPDATE cleared SET waits = 0 WHERE task_id = ? AND what = 'pictures'");
  const forget = db.prepare("DELETE FROM cleared WHERE task_id = ? AND what = 'task'");
  const picturesAt = db.prepare("SELECT at FROM cleared WHERE task_id = ? AND what = 'pictures'");
  const naming = db.prepare("SELECT body FROM tasks WHERE EXISTS (SELECT 1 FROM json_each(body, '$.after') WHERE value = ?) ORDER BY id");
  const chats = db.prepare('SELECT DISTINCT chat FROM token_spans WHERE task_id = ? AND chat IS NOT NULL');
  // A chat can have worked for other tasks too, and then its tokens count for those.
  const ofOthers = '(SELECT 1 FROM token_spans WHERE chat = ?1)';
  const dropMessages = db.prepare(`DELETE FROM token_messages WHERE chat = ?1 AND NOT EXISTS ${ofOthers}`);
  const dropFiles = db.prepare(`DELETE FROM token_files WHERE chat = ?1 AND NOT EXISTS ${ofOthers}`);
  const dropSpans = db.prepare('DELETE FROM token_spans WHERE task_id = ?');
  const dropPlace = db.prepare('DELETE FROM board_places WHERE card = ?');
  const dropRows = ['looks', 'comments', 'evidence', 'history'].map((table) => db.prepare(`DELETE FROM ${table} WHERE task_id = ?`));
  const dropTask = db.prepare('DELETE FROM tasks WHERE id = ? AND open = 0');

  return {
    /** The tasks that ended, with the time of the last line of their history. A message to your chat also changes a task, so only the history says when it ended. */
    ended: (): { task: Task; at: number }[] => ended.all().map((row) => ({ task: parse(row), at: row.at as number })),

    /** The tasks that come after this one, open or not. */
    after: (task: number): Task[] => naming.all(task).map(parse),

    clearPictures: (task: number, at: number): void => void clear.run(task, 'pictures', at),

    /** Everything that lgtm knows of a task that ended. Its lessons stay, and its number is never used again. */
    remove(task: number, at: number): void {
      for (const other of naming.all(task).map(parse)) {
        if (isOpen(other)) unlink(other, task, at);
        else {
          const { [task]: _, ...afterWhy } = other.afterWhy ?? {};
          saveBody({ ...other, after: other.after.filter((id) => id !== task), ...(other.afterWhy && { afterWhy }) });
        }
      }
      letGoOfLessons(task);
      const own = chats.all(task).map(({ chat }) => chat as string);
      dropSpans.run(task);
      for (const chat of own) for (const drop of [dropMessages, dropFiles]) drop.run(chat);
      for (const drop of dropRows) drop.run(task);
      dropPlace.run(`task ${task}`);
      if (!dropTask.run(task).changes) throw new Error(`Task ${task} did not end`);
      clear.run(task, 'task', at);
    },

    /** What still has files to go. A task that is there again, such as from a backup, keeps its files. */
    waiting: (): Cleared[] => waiting.all().map((row) => ({ ...row }) as Cleared),
    finished: ({ task, what }: Cleared): void => void (what === 'task' ? forget : finished).run(task),

    /** When the pictures of a task were deleted, or null. */
    picturesDeletedAt: (task: number): number | null => (picturesAt.get(task)?.at as number | undefined) ?? null,
  };
}

import { DatabaseSync } from 'node:sqlite';

/** Whether a chat has an open task, for a hook that runs while lgtm is off. It only reads. A database that it can't read says no. */
export function hasOpenTask(file: string, chat: string): boolean {
  try {
    const db = new DatabaseSync(file, { readOnly: true, timeout: 2_000 });
    try {
      return db.prepare("SELECT 1 FROM tasks WHERE open = 1 AND json_extract(body, '$.chat.id') = ? LIMIT 1").get(chat) !== undefined;
    } finally {
      db.close();
    }
  } catch {
    return false;
  }
}

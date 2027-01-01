import type { DatabaseSync } from 'node:sqlite';

type Kind = 'task' | 'lesson';

/**
 * The last number of each kind that was ever given out. It never goes down, so a removed task never gives its number to another one.
 * The branch of a removed task stays, and the next task with its number would begin on that work. The wiki knows a lesson only by its number.
 */
export const NUMBER_SCHEMA = `CREATE TABLE numbers (kind TEXT PRIMARY KEY CHECK (kind IN ('task', 'lesson')), last INTEGER NOT NULL) STRICT;
   INSERT INTO numbers (kind, last) SELECT 'task', coalesce(max(id), 0) FROM tasks;
   INSERT INTO numbers (kind, last) SELECT 'lesson', coalesce(max(id), 0) FROM lessons;`;

export function createNumbers(db: DatabaseSync) {
  const last = db.prepare('SELECT last FROM numbers WHERE kind = ?');
  const take = db.prepare('UPDATE numbers SET last = last + ? WHERE kind = ? RETURNING last');
  const raise = db.prepare('UPDATE numbers SET last = max(last, ?) WHERE kind = ?');
  return {
    next: (kind: Kind): number => (last.get(kind)!.last as number) + 1,
    /** Gives out as many as you ask for, one after the other, and says the first. */
    take: (kind: Kind, many = 1): number => (take.get(many, kind)!.last as number) - many + 1,
    /** These are in use, whatever the database knows of them. */
    usedUpTo: (kind: Kind, number: number): void => void raise.run(number, kind),
  };
}

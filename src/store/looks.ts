import type { DatabaseSync } from 'node:sqlite';

/** `proof` names what was on the page when you looked, so new proof needs a new look. */
export const LOOK_SCHEMA = `CREATE TABLE looks (
     task_id INTEGER NOT NULL REFERENCES tasks (id),
     decision TEXT NOT NULL,
     proof TEXT NOT NULL,
     at INTEGER NOT NULL,
     PRIMARY KEY (task_id, decision)
   ) STRICT;`;

/** `at` is the first look at this proof, and `again` the last one. */
export const LOOK_AGAIN = 'ALTER TABLE looks ADD COLUMN again INTEGER NOT NULL DEFAULT 0;';

export type Look = { proof: string; first: number; last: number };

export function createLookStore(db: DatabaseSync) {
  const save = db.prepare(`INSERT INTO looks (task_id, decision, proof, at, again) VALUES (?1, ?2, ?3, ?4, ?4)
    ON CONFLICT (task_id, decision) DO UPDATE SET at = iif(proof = ?3, at, ?4), proof = ?3, again = ?4`);
  const read = db.prepare('SELECT decision, proof, at AS first, max(at, again) AS last FROM looks WHERE task_id = ?');
  return {
    save: (task: number, decision: string, proof: string, at = Date.now()): void => void save.run(task, decision, proof, at),
    /** For each decision, the proof you last looked at. */
    of: (task: number): Map<string, Look> => new Map(read.all(task).map(({ decision, ...look }) => [decision as string, look as Look])),
  };
}

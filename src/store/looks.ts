import type { DatabaseSync } from 'node:sqlite';

/** `proof` names what was on the page when you looked, so new proof needs a new look. */
export const LOOK_SCHEMA = `CREATE TABLE looks (
     task_id INTEGER NOT NULL REFERENCES tasks (id),
     decision TEXT NOT NULL,
     proof TEXT NOT NULL,
     at INTEGER NOT NULL,
     PRIMARY KEY (task_id, decision)
   ) STRICT;`;

export function createLookStore(db: DatabaseSync) {
  const save = db.prepare('INSERT OR REPLACE INTO looks (task_id, decision, proof, at) VALUES (?, ?, ?, ?)');
  const read = db.prepare('SELECT decision, proof FROM looks WHERE task_id = ?');
  return {
    save: (task: number, decision: string, proof: string, at = Date.now()): void => void save.run(task, decision, proof, at),
    /** For each decision, the proof you last looked at. */
    of: (task: number): Map<string, string> => new Map(read.all(task).map((row) => [row.decision as string, row.proof as string])),
  };
}

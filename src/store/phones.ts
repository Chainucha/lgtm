import type { DatabaseSync } from 'node:sqlite';

export const PHONE_SCHEMA = `CREATE TABLE phones (
     endpoint TEXT PRIMARY KEY,
     p256dh TEXT NOT NULL,
     auth TEXT NOT NULL,
     page TEXT NOT NULL,
     at INTEGER NOT NULL
   ) STRICT;`;

/** The address and keys that a browser gives when you allow notifications. */
export type Device = { endpoint: string; p256dh: string; auth: string };
/** A browser that wants messages. `page` is the address it opens lgtm with. */
export type Phone = Device & { page: string };

export function createPhoneStore(db: DatabaseSync) {
  const save = db.prepare('INSERT OR REPLACE INTO phones (endpoint, p256dh, auth, page, at) VALUES (?, ?, ?, ?, ?)');
  const drop = db.prepare('DELETE FROM phones WHERE endpoint = ?');
  const all = db.prepare('SELECT endpoint, p256dh, auth, page FROM phones ORDER BY at');
  return {
    save: ({ endpoint, p256dh, auth, page }: Phone, at = Date.now()): void => void save.run(endpoint, p256dh, auth, page, at),
    drop: (endpoint: string): void => void drop.run(endpoint),
    all: (): Phone[] => all.all() as Phone[],
  };
}

import type { DatabaseSync } from 'node:sqlite';
import type { StartedAgent, StartedAgents } from '../host/host.ts';

export const AGENT_SCHEMA = `CREATE TABLE agents (
     name TEXT PRIMARY KEY,
     at INTEGER NOT NULL,
     id TEXT,
     chat TEXT
   ) STRICT;`;

export function createAgentStore(db: DatabaseSync): StartedAgents {
  const all = db.prepare('SELECT name, at, id, chat FROM agents ORDER BY at');
  const add = db.prepare('INSERT INTO agents (name, at, id, chat) VALUES (?, ?, ?, ?)');
  const learned = db.prepare('UPDATE agents SET id = ?, chat = ? WHERE name = ?');
  const drop = db.prepare('DELETE FROM agents WHERE name = ?');
  return {
    all: () => all.all() as StartedAgent[],
    add: ({ name, at, id, chat }) => void add.run(name, at, id, chat),
    learned: (name, { id, chat }) => void learned.run(id, chat, name),
    drop: (name) => void drop.run(name),
  };
}

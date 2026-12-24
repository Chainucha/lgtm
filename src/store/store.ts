import { DatabaseSync } from 'node:sqlite';
import { type Limits, projectIsFull, waitsFor } from '../core/schedule.ts';
import {
  apply, createTask, describe, type HistoryLine, isOpen, type NewTask, NotAllowed, type Task, type TaskEvent,
} from '../core/task.ts';
import type { Evidence } from '../core/proof.ts';
import { blankOut } from './secrets.ts';

const SCHEMA = [
  `CREATE TABLE tasks (
     id INTEGER PRIMARY KEY,
     project TEXT NOT NULL,
     open INTEGER NOT NULL,
     body TEXT NOT NULL,
     changed_at INTEGER NOT NULL
   ) STRICT;
   CREATE INDEX open_tasks ON tasks (id) WHERE open = 1;
   CREATE TABLE history (
     id INTEGER PRIMARY KEY,
     task_id INTEGER NOT NULL REFERENCES tasks (id),
     at INTEGER NOT NULL,
     step TEXT NOT NULL,
     what TEXT NOT NULL,
     went TEXT CHECK (went IN ('well', 'badly')),
     why TEXT NOT NULL,
     proof TEXT NOT NULL
   ) STRICT;
   CREATE INDEX history_by_task ON history (task_id, id);`,
  `CREATE TABLE evidence (
     task_id INTEGER NOT NULL REFERENCES tasks (id),
     run INTEGER NOT NULL,
     body TEXT NOT NULL,
     PRIMARY KEY (task_id, run)
   ) STRICT;`,
];

// Only free text is blanked. A secret can equal a project name or a step id, and those must stay whole.
function cleanTask(input: NewTask, clean: (text: string) => string): NewTask {
  return {
    ...input,
    title: clean(input.title),
    decisions: input.decisions.map((decision) => ({ ...decision, text: clean(decision.text) })),
    parts: input.parts.map((part) => ({ ...part, name: clean(part.name) })),
  };
}

function cleanEvent(event: TaskEvent, clean: (text: string) => string): TaskEvent {
  switch (event.kind) {
    case 'passed':
    case 'failed':
      return { ...event, why: clean(event.why), proof: event.proof.map(clean) };
    case 'changes-requested':
    case 'retried':
    case 'abandoned':
      return { ...event, why: clean(event.why) };
    case 'parts-set':
      return { ...event, parts: event.parts.map((part) => ({ ...part, name: clean(part.name) })) };
    case 'shows-set':
      return { ...event, shows: event.shows.map((shows) => ({ ...shows, what: clean(shows.what) })) };
    case 'asked':
      return { ...event, question: clean(event.question) };
    case 'decided':
      return { ...event, text: clean(event.text) };
    case 'place-failed':
      return { ...event, why: clean(event.why) };
    case 'place-ready':
    case 'started':
    case 'launched':
    case 'given':
    case 'limit-hit':
    case 'approved':
      return event;
  }
}

export type HistoryRow = HistoryLine & { at: number };

type Options = { limits: Limits; secretsOf: (project: string) => string[] };

export type Store = ReturnType<typeof openStore>;

export function openStore(file: string, { limits, secretsOf }: Options) {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON;');

  const inOneGo = <T>(work: () => T): T => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const result = work();
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };

  const version = db.prepare('PRAGMA user_version').get()!.user_version as number;
  if (version > SCHEMA.length) throw new Error(`${file} was written by a newer lgtm. Update lgtm to open it.`);
  if (version < SCHEMA.length) {
    inOneGo(() => db.exec(`${SCHEMA.slice(version).join('\n')}; PRAGMA user_version = ${SCHEMA.length}`));
  }

  const nextId = db.prepare('SELECT coalesce(max(id), 0) + 1 AS id FROM tasks');
  const oneTask = db.prepare('SELECT body FROM tasks WHERE id = ?');
  const allOpen = db.prepare('SELECT body FROM tasks WHERE open = 1 ORDER BY id');
  const saveTask = db.prepare(
    `INSERT INTO tasks (id, project, open, body, changed_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET open = excluded.open, body = excluded.body, changed_at = excluded.changed_at`,
  );
  const addHistory = db.prepare(
    'INSERT INTO history (task_id, at, step, what, went, why, proof) VALUES (?, ?, ?, ?, ?, ?, ?)',
  );
  const readHistory = db.prepare(
    'SELECT at, step, what, went, why, proof FROM history WHERE task_id = ? ORDER BY id',
  );

  const saveEvidence = db.prepare('INSERT OR REPLACE INTO evidence (task_id, run, body) VALUES (?, ?, ?)');
  const lastEvidence = db.prepare('SELECT body FROM evidence WHERE task_id = ? ORDER BY run DESC LIMIT 1');

  const parse = (row: Record<string, unknown>) => JSON.parse(row.body as string) as Task;
  const save = (task: Task, at: number) => {
    saveTask.run(task.id, task.project, Number(isOpen(task)), JSON.stringify(task), at);
  };
  const log = (id: number, at: number, line: HistoryLine) =>
    addHistory.run(id, at, line.step, line.what, line.went, line.why, JSON.stringify(line.proof));

  const task = (id: number): Task => {
    const row = oneTask.get(id);
    if (!row) throw new NotAllowed(`There is no task ${id}`);
    return parse(row);
  };
  const openTasks = () => allOpen.all().map(parse);

  return {
    task,
    openTasks,
    nextId: () => nextId.get()!.id as number,

    create(input: NewTask, at = Date.now()): Task {
      const secrets = secretsOf(input.project);
      const clean = cleanTask(input, (text) => blankOut(text, secrets));
      return inOneGo(() => {
        const full = projectIsFull(clean.project, openTasks(), limits);
        if (full) throw new NotAllowed(full);
        const created = createTask(nextId.get()!.id as number, clean, at);
        save(created, at);
        log(created.id, at, { step: created.step, what: `Task created: ${created.title}`, went: null, why: '', proof: [] });
        return created;
      });
    },

    record(id: number, event: TaskEvent, at = Date.now()): Task {
      return inOneGo(() => {
        const before = task(id);
        const secrets = secretsOf(before.project);
        const clean = cleanEvent(event, (text) => blankOut(text, secrets));
        if (clean.kind === 'started') {
          const wait = waitsFor(before, openTasks(), limits, at);
          if (wait) throw new NotAllowed(`Task ${id} waits for ${wait}`);
        }
        const after = apply(before, clean, at);
        if (after === before) return before;
        save(after, at);
        const line = describe(before, clean, after);
        if (line) log(id, at, line);
        return after;
      });
    },

    /** A sign of life from the agent on this step. It changes no history. */
    heard(id: number, waiting = false, at = Date.now()): void {
      inOneGo(() => {
        const current = task(id);
        if (current.state.kind === 'running') save({ ...current, state: { ...current.state, heardAt: at, waiting } }, at);
      });
    },

    /** What lgtm itself saw. The check runner has already taken the secrets out. */
    saveEvidence: (id: number, evidence: Evidence) => void saveEvidence.run(id, evidence.run, JSON.stringify(evidence)),

    evidence(id: number): Evidence | null {
      const row = lastEvidence.get(id);
      return row ? (JSON.parse(row.body as string) as Evidence) : null;
    },

    /** Orca can give the same chat a new terminal, so the last one that gave a command counts. */
    setTerminal(id: number, terminal: string, at = Date.now()): void {
      inOneGo(() => {
        const current = task(id);
        if (current.terminal !== terminal) save({ ...current, terminal }, at);
      });
    },

    history: (id: number): HistoryRow[] =>
      readHistory.all(id).map((row) => ({ ...row, proof: JSON.parse(row.proof as string) }) as HistoryRow),

    close: () => db.close(),
  };
}

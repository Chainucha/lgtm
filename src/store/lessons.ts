import type { DatabaseSync } from 'node:sqlite';
import type { KeptLesson } from '../core/prune.ts';
import type { EndedTask, Learned, Lesson, LessonState, Line } from '../core/lesson.ts';
import { type Errand, NotAllowed, type Task } from '../core/task.ts';
import type { createNumbers } from './numbers.ts';

/** One reading of ended tasks, as far as it got. A server that starts again goes on from here. */
export type Learning =
  | ({ kind: 'running'; stage: 'lessons' | 'lessons again'; tasks: number[] } & Errand)
  /** `telling` holds what the wiki is being told, because you can reject a lesson meanwhile. */
  | ({ kind: 'running'; stage: 'wiki'; tasks: number[]; telling: { lesson: number; state: LessonState }[] } & Errand)
  | { kind: 'failed'; at: number; why: string; notBefore: number };

/** `told` is the state the wiki was last told about. The wiki is behind while it differs from `state`. */
export const LESSON_SCHEMA = `CREATE TABLE lessons (
     id INTEGER PRIMARY KEY,
     project TEXT NOT NULL,
     kind TEXT NOT NULL CHECK (kind IN ('keep', 'avoid')),
     text TEXT NOT NULL,
     cause TEXT,
     task_id INTEGER NOT NULL REFERENCES tasks (id),
     line_id INTEGER REFERENCES history (id),
     at INTEGER NOT NULL,
     state TEXT NOT NULL DEFAULT 'in use' CHECK (state IN ('in use', 'out of date', 'rejected')),
     told TEXT
   ) STRICT;
   CREATE TABLE tasks_read (task_id INTEGER PRIMARY KEY REFERENCES tasks (id), at INTEGER NOT NULL) STRICT;
   CREATE TABLE learning (id INTEGER PRIMARY KEY CHECK (id = 1), body TEXT NOT NULL) STRICT;`;

/** One row for each lesson that a run of a step received. The counts on the Lessons page come from these rows and the history. */
export const GIVEN_SCHEMA = `CREATE TABLE lessons_given (
     task_id INTEGER NOT NULL REFERENCES tasks (id),
     run INTEGER NOT NULL,
     lesson_id INTEGER NOT NULL REFERENCES lessons (id),
     step TEXT NOT NULL,
     at INTEGER NOT NULL,
     PRIMARY KEY (task_id, run, lesson_id)
   ) STRICT, WITHOUT ROWID;
   CREATE INDEX lessons_given_by_lesson ON lessons_given (lesson_id, task_id);`;

/**
 * A lesson stays when its task is removed, so nothing ties it to the task or the history any more. The numbers of both stay in it.
 * The `removed_` columns hold what the removed tasks that got the lesson count for, and when the last of them got it.
 * Other tables name this one, so this runs only while foreign keys are off.
 */
export const LESSONS_ALONE = `CREATE TABLE new_lessons (
     id INTEGER PRIMARY KEY,
     project TEXT NOT NULL,
     kind TEXT NOT NULL CHECK (kind IN ('keep', 'avoid')),
     text TEXT NOT NULL,
     cause TEXT,
     task_id INTEGER NOT NULL,
     line_id INTEGER,
     at INTEGER NOT NULL,
     state TEXT NOT NULL DEFAULT 'in use' CHECK (state IN ('in use', 'out of date', 'rejected')),
     told TEXT,
     removed_tasks INTEGER NOT NULL DEFAULT 0,
     removed_reworked INTEGER NOT NULL DEFAULT 0,
     removed_at INTEGER
   ) STRICT;
   INSERT INTO new_lessons (id, project, kind, text, cause, task_id, line_id, at, state, told)
     SELECT id, project, kind, text, cause, task_id, line_id, at, state, told FROM lessons;
   DROP TABLE lessons;
   ALTER TABLE new_lessons RENAME TO lessons;`;

/** How many tasks got a lesson, and how many of them needed rework after that. */
export type Uses = { tasks: number; reworked: number };

type Options = {
  inOneGo: <T>(work: () => T) => T;
  parse: (row: Record<string, unknown>) => Task;
  clean: (project: string, text: string) => string;
  numbers: Pick<ReturnType<typeof createNumbers>, 'take'>;
};

export type LessonStore = ReturnType<typeof createLessonStore>;

export function createLessonStore(db: DatabaseSync, { inOneGo, parse, clean, numbers }: Options) {
  const COLUMNS = 'id, project, kind, text, cause, task_id AS task, line_id AS line, at, state';
  const all = db.prepare(`SELECT ${COLUMNS} FROM lessons ORDER BY id DESC`);
  // A task that passed the first time, with no change asked for, has nothing to teach.
  const waiting = db.prepare(
    `SELECT body FROM tasks t WHERE open = 0 AND NOT EXISTS (SELECT 1 FROM tasks_read r WHERE r.task_id = t.id)
     AND json_extract(body, '$.place.kind') <> 'none'
     AND (json_extract(body, '$.state.kind') = 'abandoned' OR EXISTS (SELECT 1 FROM history h WHERE h.task_id = t.id AND h.went = 'badly')) ORDER BY id`,
  );
  const lines = db.prepare('SELECT id, step, what, went, why, proof FROM history WHERE task_id = ? ORDER BY id');
  const add = db.prepare('INSERT INTO lessons (id, project, kind, text, cause, task_id, line_id, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  const correct = db.prepare("UPDATE lessons SET text = ?, cause = ?, task_id = ?, line_id = ?, at = ?, told = iif(told IS NULL, NULL, 'other words'), removed_tasks = 0, removed_reworked = 0, removed_at = NULL WHERE id = ? AND state = 'in use'");
  const retire = db.prepare("UPDATE lessons SET state = 'out of date' WHERE id = ? AND state = 'in use'");
  const markRead = db.prepare('INSERT OR IGNORE INTO tasks_read (task_id, at) VALUES (?, ?)');
  const setState = db.prepare('UPDATE lessons SET state = ? WHERE id = ?');
  // A lesson the wiki never got doesn't have to be taken out again.
  const UNTOLD = "(state IS NOT told AND (told IS NOT NULL OR state = 'in use'))";
  const untold = db.prepare(`SELECT ${COLUMNS} FROM lessons WHERE ${UNTOLD} ORDER BY id`);
  const kept = db.prepare(`SELECT ${COLUMNS}, ${UNTOLD} AS untold, nullif(max(coalesce(removed_at, 0), coalesce((SELECT max(g.at) FROM lessons_given g WHERE g.lesson_id = lessons.id), 0)), 0) AS lastGiven FROM lessons ORDER BY id`);
  const firstGiven = db.prepare('SELECT min(at) AS at FROM lessons_given');
  const started = db.prepare(`SELECT count(*) AS n FROM tasks t WHERE t.project = ? AND json_extract(t.body, '$.runs') > 0
    AND (SELECT min(h.at) FROM history h WHERE h.task_id = t.id) >= ?`);
  const dropUses = db.prepare('DELETE FROM lessons_given WHERE lesson_id = ?');
  const dropLesson = db.prepare('DELETE FROM lessons WHERE id = ?');
  const setTold = db.prepare('UPDATE lessons SET told = ? WHERE id = ?');
  const readLearning = db.prepare('SELECT body FROM learning WHERE id = 1');
  const saveLearning = db.prepare('INSERT INTO learning (id, body) VALUES (1, ?) ON CONFLICT (id) DO UPDATE SET body = excluded.body');
  const dropLearning = db.prepare('DELETE FROM learning');
  // You can delete a lesson while the agent that gets it is starting. Then there is nothing to count.
  const give = db.prepare('INSERT OR IGNORE INTO lessons_given (task_id, run, lesson_id, step, at) SELECT ?1, ?2, id, ?4, ?5 FROM lessons WHERE id = ?3');
  // A corrected lesson has new words, so what came before them doesn't count. A merge that the main branch overtook is no failure, see task.ts.
  const USES = `WITH first AS (
       SELECT g.lesson_id, g.task_id, min(g.at) AS at, max(g.at) AS last FROM lessons_given g JOIN lessons l ON l.id = g.lesson_id
       WHERE g.at >= l.at GROUP BY g.lesson_id, g.task_id
     ), uses AS (
       SELECT lesson_id, task_id, last, EXISTS (
         SELECT 1 FROM history h
         WHERE h.task_id = first.task_id AND h.at > first.at AND h.kind IN ('failed', 'changes-requested')
       ) AS reworked FROM first
     )`;
  const countUses = db.prepare(
    `${USES} SELECT l.id AS lesson, l.removed_tasks + count(u.task_id) AS tasks, l.removed_reworked + coalesce(sum(u.reworked), 0) AS reworked
     FROM lessons l LEFT JOIN uses u ON u.lesson_id = l.id GROUP BY l.id HAVING tasks > 0`,
  );
  const keepUses = db.prepare(
    `${USES} UPDATE lessons SET removed_tasks = removed_tasks + 1, removed_reworked = removed_reworked + u.reworked, removed_at = max(coalesce(removed_at, 0), u.last)
     FROM uses u WHERE u.task_id = ? AND u.lesson_id = lessons.id`,
  );
  const dropGiven = db.prepare('DELETE FROM lessons_given WHERE task_id = ?');
  const dropRead = db.prepare('DELETE FROM tasks_read WHERE task_id = ?');

  return {
    all: () => all.all() as Lesson[],
    waiting: (): Task[] => waiting.all().map(parse),
    withLines: (task: Task): EndedTask => ({ task, lines: lines.all(task.id).map((row) => ({ ...row, proof: JSON.parse(row.proof as string) }) as Line) }),

    /** Saves what a reading brought and never reads those tasks again. */
    learned(tasks: Task[], { lessons, changes }: Pick<Learned, 'lessons' | 'changes'>, at = Date.now()): void {
      const projectOf = (id: number) => tasks.find((task) => task.id === id)!.project;
      const cleaned = (id: number, text: string | null) => text && clean(projectOf(id), text);
      inOneGo(() => {
        for (const { kind, text, cause, task, line } of lessons) add.run(numbers.take('lesson'), projectOf(task), kind, cleaned(task, text)!, cleaned(task, cause), task, line, at);
        for (const { lesson, text, cause, task, line } of changes) {
          if (text === null) retire.run(lesson);
          else correct.run(cleaned(task, text)!, cleaned(task, cause), task, line, at, lesson);
        }
        for (const { id } of tasks) markRead.run(id, at);
      });
    },

    /** Keeps which lessons a step received. Its work can be read many times in one run, and that stays one. */
    given({ task, run, step }: { task: number; run: number; step: string }, lessons: Lesson[], at = Date.now()): void {
      inOneGo(() => lessons.forEach(({ id }) => give.run(task, run, id, step, at)));
    },

    /** By the id of the lesson. This is only for you to read, and nothing that an agent gets depends on it. */
    uses: () => new Map(countUses.all().map(({ lesson, tasks, reworked }) => [lesson as number, { tasks, reworked } as Uses])),

    /** You can reject a lesson, and take that back. */
    choose(id: number, state: 'in use' | 'rejected'): void {
      if (!setState.run(state, id).changes) throw new NotAllowed('That lesson does not exist');
    },

    /** All of them, with what says whether they are still of use. */
    kept: (): KeptLesson[] => kept.all().map((row) => ({ ...row, untold: row.untold === 1 }) as KeptLesson),
    firstGiven: () => firstGiven.get()!.at as number | null,
    started: (project: string, since: number) => started.get(project, since)!.n as number,

    /** For good. The caller has a transaction open. */
    drop(lesson: number): void {
      dropUses.run(lesson);
      dropLesson.run(lesson);
    },

    /** Before a task is removed. Its lessons stay, and so do the counts of those that it got. The caller has a transaction open, and still has the history. */
    letGo(task: number): void {
      keepUses.run(task);
      dropGiven.run(task);
      dropRead.run(task);
    },

    untold: () => untold.all() as Lesson[],
    told: (telling: { lesson: number; state: LessonState }[]) => inOneGo(() => telling.forEach(({ lesson, state }) => setTold.run(state, lesson))),

    learning(): Learning | null {
      const row = readLearning.get();
      return row ? (JSON.parse(row.body as string) as Learning) : null;
    },
    setLearning: (learning: Learning | null) => void (learning ? saveLearning.run(JSON.stringify(learning)) : dropLearning.run()),
  };
}

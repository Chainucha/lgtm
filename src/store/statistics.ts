import type { DatabaseSync } from 'node:sqlite';
import type { HistoryRow } from '../core/path.ts';
import type { Task } from '../core/task.ts';

type Options = { parse: (row: Record<string, unknown>) => Task };
/** As long as `body` and `lastLine` are the same, nothing about the task or its history changed. `isWhole` says whether lgtm has read all of its tokens, and is null for a task that used none. */
export type EndedTask = { id: number; body: string; lastLine: number | null; isWhole: boolean | null };

/** Reads the tasks that ended, for the page Statistics. It changes nothing and keeps no numbers of its own. */
export function createStatisticsStore(db: DatabaseSync, { parse }: Options) {
  const ended = db.prepare(`SELECT t.id, t.body, (SELECT max(h.id) FROM history h WHERE h.task_id = t.id) AS lastLine,
      (SELECT min(s.settled AND NOT s.missing AND NOT s.lost) FROM token_spans s WHERE s.task_id = t.id) AS whole
    FROM tasks t WHERE t.open = 0 ORDER BY t.id`);
  // Only a line without a kind needs its words, see `oldKind`.
  const lines = db.prepare("SELECT at, step, kind, went, iif(kind IS NULL, what, '') AS what FROM history WHERE task_id = ? ORDER BY id");
  const gone = db.prepare("SELECT max(0, (SELECT last FROM numbers WHERE kind = 'task') - count(*)) AS n FROM tasks");

  return {
    ended: (): EndedTask[] => ended.all().map(({ id, body, lastLine, whole }) => ({ id, body, lastLine, isWhole: whole === null ? null : whole === 1 }) as EndedTask),

    read: ({ id, body }: EndedTask): { task: Task; history: HistoryRow[] } =>
      ({ task: parse({ body }), history: lines.all(id).map((line) => ({ ...line, why: '', proof: [] }) as unknown as HistoryRow) }),

    /** How many numbers of tasks have no task here. You removed it, or only its branch came here, see `tasksUpTo`. */
    gone: () => gone.get()!.n as number,
  };
}

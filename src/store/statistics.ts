import type { DatabaseSync } from 'node:sqlite';
import type { HistoryRow } from '../core/path.ts';
import type { Ended } from '../core/statistics.ts';
import type { Task } from '../core/task.ts';

type Options = { parse: (row: Record<string, unknown>) => Task };
/** `isWhole` says whether lgtm has read all tokens of the task. It is missing for a task that used none. */
export type EndedTask = Omit<Ended, 'used'> & { isWhole?: boolean };
type Line = [task: number, at: HistoryRow['at'], step: string, kind: HistoryRow['kind'], went: HistoryRow['went'], what: string];

/** Reads the tasks that ended, for the page Statistics. It changes nothing and keeps no numbers of its own. */
export function createStatisticsStore(db: DatabaseSync, { parse }: Options) {
  const tasks = db.prepare('SELECT body FROM tasks WHERE open = 0 ORDER BY id');
  // Only a line without a kind needs its words, see `oldKind`. Reading the table from its start to its end is faster than to look up the lines of each task.
  const lines = db.prepare(`SELECT task_id, at, step, kind, went, iif(kind IS NULL, what, '')
    FROM history WHERE task_id NOT IN (SELECT id FROM tasks WHERE open = 1) ORDER BY id`);
  // These are many rows, and an object for each of them takes twice as long.
  lines.setReturnArrays(true);
  const whole = db.prepare(`SELECT s.task_id AS id, min(s.settled AND NOT s.missing AND NOT s.lost) AS whole
    FROM tasks t JOIN token_spans s ON s.task_id = t.id WHERE t.open = 0 GROUP BY s.task_id`);
  const gone = db.prepare("SELECT max(0, (SELECT last FROM numbers WHERE kind = 'task') - count(*)) AS n FROM tasks");

  /** The tasks that ended and used tokens, and whether lgtm has read all of them. */
  const tokensRead = (): Map<number, boolean> => new Map(whole.all().map((row) => [row.id as number, row.whole === 1]));

  return {
    tokensRead,

    ended(): EndedTask[] {
      const histories = new Map<number, HistoryRow[]>();
      for (const [task, at, step, kind, went, what] of lines.all() as unknown as Line[]) {
        const line: HistoryRow = { at, step, kind, went, what, why: '', proof: [] };
        const history = histories.get(task);
        if (history) history.push(line);
        else histories.set(task, [line]);
      }
      const read = tokensRead();
      return tasks.all().map((row) => {
        const { id, project, title, loop, rounds, step, state, contest } = parse(row);
        const isWhole = read.get(id);
        return { id, project, title, loop, rounds, step, state, contest, history: histories.get(id) ?? [], ...(isWhole !== undefined && { isWhole }) };
      });
    },

    /** How many numbers of tasks have no task here. You removed it, or only its branch came here, see `tasksUpTo`. */
    gone: () => gone.get()!.n as number,
  };
}

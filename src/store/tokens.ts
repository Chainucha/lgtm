import type { DatabaseSync } from 'node:sqlite';
import type { Task } from '../core/task.ts';
import { type ChatAtWork, chatsAtWork } from '../core/tokens.ts';
import type { Tokens } from '../core/weigh.ts';
import type { Piece } from '../host/usage.ts';

/**
 * `token_spans` says which chat worked for which task, and from when to when. A span is settled once lgtm has read all of it, and `missing` means that
 * something in it could not be counted. The last command is for the tasks that ran before lgtm counted: their span has no chat, so their count is never complete.
 */
export const TOKEN_SCHEMA = `CREATE TABLE token_spans (
     id INTEGER PRIMARY KEY,
     task_id INTEGER NOT NULL REFERENCES tasks (id),
     run INTEGER NOT NULL,
     step TEXT NOT NULL,
     who TEXT NOT NULL CHECK (who IN ('agent', 'you', 'adviser')),
     chat TEXT,
     from_at INTEGER NOT NULL,
     to_at INTEGER,
     settled INTEGER NOT NULL DEFAULT 0,
     missing INTEGER NOT NULL DEFAULT 0
   ) STRICT;
   CREATE INDEX token_spans_by_task ON token_spans (task_id);
   CREATE INDEX token_spans_by_chat ON token_spans (chat);
   CREATE INDEX open_token_spans ON token_spans (id) WHERE settled = 0;
   CREATE TABLE token_messages (
     chat TEXT NOT NULL,
     message TEXT NOT NULL,
     at INTEGER NOT NULL,
     model TEXT NOT NULL,
     input INTEGER NOT NULL,
     write_5m INTEGER NOT NULL,
     write_1h INTEGER NOT NULL,
     read INTEGER NOT NULL,
     output INTEGER NOT NULL,
     PRIMARY KEY (chat, message)
   ) STRICT, WITHOUT ROWID;
   CREATE INDEX token_messages_by_id ON token_messages (message);
   CREATE TABLE token_files (
     file TEXT PRIMARY KEY,
     chat TEXT NOT NULL,
     read_to INTEGER NOT NULL,
     odd_at INTEGER
   ) STRICT;
   INSERT INTO token_spans (task_id, run, step, who, from_at, to_at, settled, missing)
     SELECT id, 0, json_extract(body, '$.step'), 'agent', changed_at, changed_at, 1, 1 FROM tasks WHERE json_extract(body, '$.runs') > 0;`;

/** A chat that lgtm still reads for a task. `to` is null while it works. */
export type OpenSpan = { id: number; task: number; chat: string; who: ChatAtWork['who']; from: number; to: number | null };
export type TokenRow = Tokens & { step: string; who: ChatAtWork['who']; model: string };
/** What a task used, one row for each step, worker and model. `missing` means that it used more than this. */
export type TokenCount = { rows: TokenRow[]; missing: boolean };

export type TokenStore = ReturnType<typeof createTokenStore>;

/** Whether a message belongs to a span. The chat of an agent was made for its task, so all of it does. */
const IN_SPAN = "m.chat = s.chat AND (s.who <> 'you' OR (m.at >= s.from_at AND (s.to_at IS NULL OR m.at <= s.to_at)))";

export function createTokenStore(db: DatabaseSync, inOneGo: (work: () => void) => void) {
  const working = db.prepare('SELECT id, run, step, who, chat FROM token_spans WHERE task_id = ? AND to_at IS NULL');
  const begin = db.prepare('INSERT INTO token_spans (task_id, run, step, who, chat, from_at) VALUES (?, ?, ?, ?, ?, ?)');
  const end = db.prepare('UPDATE token_spans SET to_at = ? WHERE id = ?');
  const open = db.prepare('SELECT id, task_id AS task, chat, who, from_at AS "from", to_at AS "to" FROM token_spans WHERE settled = 0 ORDER BY id');
  const readTo = db.prepare('SELECT read_to FROM token_files WHERE file = ?');
  const saveFile = db.prepare(`INSERT INTO token_files (file, chat, read_to, odd_at) VALUES (?, ?, ?, ?)
    ON CONFLICT (file) DO UPDATE SET read_to = excluded.read_to, odd_at = max(coalesce(odd_at, excluded.odd_at), coalesce(excluded.odd_at, odd_at))`);
  const saveMessage = db.prepare(`INSERT INTO token_messages (chat, message, at, model, input, write_5m, write_1h, read, output) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT (chat, message) DO UPDATE SET at = min(at, excluded.at), input = max(input, excluded.input), write_5m = max(write_5m, excluded.write_5m),
      write_1h = max(write_1h, excluded.write_1h), read = max(read, excluded.read), output = max(output, excluded.output)`);
  // Nothing at all in a chat that has ended is never right, so that is missing too.
  const look = db.prepare(`UPDATE token_spans AS s SET missing = ?2
    OR EXISTS (SELECT 1 FROM token_files f WHERE f.chat = s.chat AND f.odd_at IS NOT NULL AND (s.who <> 'you' OR (f.odd_at >= s.from_at AND (s.to_at IS NULL OR f.odd_at <= s.to_at))))
    OR (s.to_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM token_messages m WHERE ${IN_SPAN}))
    WHERE s.id = ?1 RETURNING missing`);
  const settle = db.prepare('UPDATE token_spans SET settled = 1 WHERE id = ?');
  const missing = db.prepare('SELECT max(missing) AS missing FROM token_spans WHERE task_id = ?');
  // A message of your chat can belong to steps of two tasks at once. Then each gets its part of it.
  const count = db.prepare(`WITH mine AS (
      SELECT m.message, min(s.id) AS span, max(m.model) AS model, max(m.input) AS input, max(m.write_5m) AS write5m, max(m.write_1h) AS write1h, max(m.read) AS read, max(m.output) AS output
      FROM token_spans s JOIN token_messages m ON ${IN_SPAN} WHERE s.task_id = ? GROUP BY m.message
    ), shares AS (
      SELECT m.message, count(DISTINCT s.task_id) AS tasks FROM mine JOIN token_messages m ON m.message = mine.message JOIN token_spans s ON ${IN_SPAN} GROUP BY m.message
    )
    SELECT s.step, s.who, mine.model, sum(1.0 * input / tasks) AS input, sum(1.0 * write5m / tasks) AS write5m, sum(1.0 * write1h / tasks) AS write1h, sum(1.0 * read / tasks) AS read, sum(1.0 * output / tasks) AS output
    FROM mine JOIN shares ON shares.message = mine.message JOIN token_spans s ON s.id = mine.span GROUP BY s.step, s.who, mine.model ORDER BY min(s.id), mine.model`);

  return {
    /** Begins and ends spans, so that they fit who works for the task now. It belongs to every save of a task. */
    follow(task: Task, at: number): void {
      const now = chatsAtWork(task);
      const before = working.all(task.id) as (ChatAtWork & { id: number })[];
      const isSame = (a: ChatAtWork, b: ChatAtWork) => a.chat === b.chat && a.who === b.who && a.run === b.run && a.step === b.step;
      for (const span of before) if (!now.some((one) => isSame(one, span))) end.run(at, span.id);
      for (const one of now) if (!before.some((span) => isSame(one, span))) begin.run(task.id, one.run, one.step, one.who, one.chat, at);
    },

    /** The spans that lgtm has not read to the end. */
    open: (): OpenSpan[] => open.all() as OpenSpan[],

    readTo: (file: string): number => (readTo.get(file)?.read_to as number | undefined) ?? 0,

    /** Saves what was read together with how far, so that a restart in between neither skips nor doubles anything. */
    add(chat: string, file: string, { readTo, said, oddAt }: Piece): void {
      inOneGo(() => {
        for (const { message, at, model, input, write5m, write1h, read, output } of said) saveMessage.run(chat, message, at, model, input, write5m, write1h, read, output);
        saveFile.run(file, chat, readTo, oddAt);
      });
    },

    /** After a look at the files of a chat. `unread` means that one of them could not be read. */
    looked(chat: string, { unread, settled }: { unread: boolean; settled: (span: OpenSpan & { missing: boolean }) => boolean }): void {
      inOneGo(() => {
        for (const span of (open.all() as OpenSpan[]).filter((one) => one.chat === chat)) {
          const isMissing = look.get(span.id, Number(unread))!.missing === 1;
          if (settled({ ...span, missing: isMissing })) settle.run(span.id);
        }
      });
    },

    /** Null for a task that used nothing yet. */
    of(task: number): TokenCount | null {
      const rows = count.all(task).map((row) => ({ ...row }) as TokenRow);
      const isMissing = missing.get(task)!.missing === 1;
      return rows.length || isMissing ? { rows, missing: isMissing } : null;
    },
  };
}

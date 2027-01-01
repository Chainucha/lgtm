import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { circleProblem, type Link } from '../core/links.ts';
import { heldByQueue, type Limits, nextInQueue, projectIsFull, queueOf, waitsFor } from '../core/schedule.ts';
import {
  apply, type ChatRef, createTask, describe, type HistoryLine, isOpen, type Message, type NewTask, NotAllowed, stepOf, type Task, type TaskEvent,
} from '../core/task.ts';
import { MAIN } from '../core/loop.ts';
import type { Words } from '../core/message.ts';
import type { HistoryRow, LineKind } from '../core/path.ts';
import type { Place } from '../core/place.ts';
import type { Evidence } from '../core/proof.ts';
import { AGENT_SCHEMA, createAgentStore } from './agents.ts';
import { BOARD_SCHEMA, createBoardStore } from './board.ts';
import { createLessonStore, GIVEN_SCHEMA, LESSON_SCHEMA } from './lessons.ts';
import { createLookStore, LOOK_AGAIN, LOOK_SCHEMA } from './looks.ts';
import { createPhoneStore, PHONE_SCHEMA } from './phones.ts';
import { blankOut } from './secrets.ts';
import { createTokenStore, TOKEN_SCHEMA } from './tokens.ts';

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
   ) STRICT;
   CREATE TABLE comments (
     id INTEGER PRIMARY KEY,
     task_id INTEGER NOT NULL REFERENCES tasks (id),
     at INTEGER NOT NULL,
     decision TEXT,
     text TEXT NOT NULL,
     sent INTEGER NOT NULL DEFAULT 0
   ) STRICT;
   CREATE INDEX comments_by_task ON comments (task_id, id);`,
  BOARD_SCHEMA,
  LESSON_SCHEMA,
  // What a line is about. Older lines keep null, see core/path.ts.
  'ALTER TABLE history ADD COLUMN kind TEXT;',
  // Nothing changes in the tables. An older lgtm would take the steps Test together and Merge for more checks, so it must not open this.
  'SELECT 1;',
  `${LOOK_SCHEMA}
   ${PHONE_SCHEMA}`,
  LOOK_AGAIN,
  // Nothing changes in the tables. An older lgtm would merge the work of a pull request here, so it must not open this.
  'SELECT 1;',
  GIVEN_SCHEMA,
  // Nothing changes in the tables. An older lgtm does not know a task in the queue and could not even show it, so it must not open this.
  'SELECT 1;',
  AGENT_SCHEMA,
  // The model of a try, on its start and its result. A line without a try has none, and neither has an older one.
  'ALTER TABLE history ADD COLUMN model TEXT;',
  TOKEN_SCHEMA,
  // A message goes to a listener of the chat now. An older lgtm would look for its terminal, so it must not open this.
  // What was under way to a terminal goes out again, and the chat knows its terminal itself.
  `UPDATE tasks SET body = json_remove(body, '$.message.sent', '$.message.maybeSent', '$.message.problem') WHERE open = 1 AND json_extract(body, '$.message.readAt') IS NULL;
   UPDATE tasks SET body = json_set(body, '$.chat.terminal', json_extract(body, '$.terminal'))
     WHERE open = 1 AND json_extract(body, '$.chat.id') IS NOT NULL AND json_extract(body, '$.terminal') IS NOT NULL;`,
  // Nothing changes in the tables. An older lgtm would leave an agent that asked you waiting for ever, so it must not open this.
  'SELECT 1;',
  // Nothing changes in the tables. An older lgtm knows no rounds, and would stop a loop after two failed checks, so it must not open this.
  'SELECT 1;',
  // Nothing changes in the tables. An older lgtm knows no loop on auto, and would let it go on without any limit, so it must not open this.
  'SELECT 1;',
];

// An open task, or one that an open task comes after.
const IN_PLAY = "(open = 1 OR id IN (SELECT link.value FROM tasks waiting, json_each(waiting.body, '$.after') link WHERE waiting.open = 1))";

// Only free text is blanked. A secret can equal a project name or a step id, and those must stay whole.
function cleanTask(input: NewTask, clean: (text: string) => string): NewTask {
  return {
    ...input,
    title: clean(input.title),
    ...(input.handover !== undefined && { handover: clean(input.handover) }),
    decisions: input.decisions.map((decision) => ({ ...decision, text: clean(decision.text) })),
    parts: input.parts.map((part) => ({ ...part, name: clean(part.name) })),
  };
}

function cleanEvent(event: TaskEvent, clean: (text: string) => string): TaskEvent {
  switch (event.kind) {
    case 'passed':
      return { ...event, why: clean(event.why), proof: event.proof.map(clean), ...(event.notDone && { notDone: event.notDone.map((one) => ({ ...one, text: clean(one.text) })) }) };
    case 'remarked':
      return { ...event, why: clean(event.why), proof: event.proof.map(clean), list: event.list.map(clean) };
    case 'failed':
      return { ...event, why: clean(event.why), proof: event.proof.map(clean), ...(event.failures && { failures: event.failures.map((one) => ({ ...one, name: clean(one.name), ...(one.says && { says: clean(one.says) }) })) }) };
    case 'broke':
    case 'misnamed':
      return { ...event, why: clean(event.why), proof: event.proof.map(clean) };
    case 'changes-requested':
    case 'retried':
    case 'abandoned':
      return { ...event, why: clean(event.why) };
    case 'parts-set':
      return { ...event, parts: event.parts.map((part) => ({ ...part, name: clean(part.name) })), ...(event.leftOut && { leftOut: event.leftOut.map(clean) }) };
    case 'shows-set':
      return { ...event, shows: event.shows.map((shows) => ({ ...shows, what: clean(shows.what), ...(shows.name && { name: clean(shows.name) }) })) };
    case 'judged':
      return { ...event, rulings: event.rulings.map((one) => ({ ...one, says: clean(one.says) })) };
    case 'asked':
      return { ...event, question: clean(event.question), ...(event.options && { options: event.options.map(clean) }) };
    case 'agent-asked':
      return { ...event, questions: event.questions.map(({ question, options }) => ({ question: clean(question), ...(options && { options: options.map(clean) }) })) };
    case 'decided':
    case 'answered':
      return { ...event, text: clean(event.text) };
    case 'linked':
      return { ...event, after: event.after.map((link) => ({ ...link, why: clean(link.why) })) };
    case 'sent-away':
      return { ...event, did: clean(event.did), says: clean(event.says) };
    case 'looked':
      return { ...event, says: clean(event.says) };
    case 'overtaken':
    case 'went-out':
    case 'closed':
    case 'place-failed':
    case 'no-advice':
      return { ...event, why: clean(event.why) };
    case 'advised':
      return { ...event, text: clean(event.text) };
    case 'models-planned':
      return { ...event, leftOut: event.leftOut.map(clean), ...(event.risk && { risk: clean(event.risk) }) };
    case 'let-in':
    case 'sorted':
    case 'place-ready':
    case 'started':
    case 'ran':
    case 'model-chosen':
    case 'launched':
    case 'given':
    case 'pushing':
    case 'pushed':
    case 'went-ahead':
    case 'part-worked':
    case 'watched':
    case 'limit-hit':
    case 'over-limit':
    case 'limit-set':
    case 'limit-lifted':
    case 'one-more-step':
    case 'approved':
    case 'went-on':
    case 'unlinked':
    case 'advice-asked':
    case 'advice-moved':
      return event;
  }
}

/** `decision` is null for a comment about the whole task. `sent` means it went out with a change request. */
export type Comment = { id: number; at: number; decision: string | null; text: string; sent: boolean };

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
  const allInPlay = db.prepare(`SELECT body FROM tasks WHERE ${IN_PLAY} ORDER BY id`);
  const saveTask = db.prepare(
    `INSERT INTO tasks (id, project, open, body, changed_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET open = excluded.open, body = excluded.body, changed_at = excluded.changed_at`,
  );
  const saveBody = db.prepare('UPDATE tasks SET body = ? WHERE id = ?');
  const addHistory = db.prepare(
    'INSERT INTO history (task_id, at, step, kind, what, went, why, proof, model) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
  );
  const readHistory = db.prepare(
    'SELECT at, step, kind, what, went, why, proof, model FROM history WHERE task_id = ? ORDER BY id',
  );

  const saveEvidence = db.prepare('INSERT OR REPLACE INTO evidence (task_id, run, body) VALUES (?, ?, ?)');
  const taskEvidence = db.prepare('SELECT body FROM evidence WHERE task_id = ? ORDER BY run');
  const lastEvidence = db.prepare('SELECT body FROM evidence WHERE task_id = ? ORDER BY run DESC LIMIT 1');

  const projectEvidence = db.prepare(
    'SELECT e.task_id, e.body FROM evidence e JOIN tasks t ON t.id = e.task_id WHERE t.project = ? ORDER BY e.rowid DESC LIMIT 1',
  );
  // The queue is there anyway. If it counted, a long one would push out work that ended just now and may still wait for you to merge it.
  const allTasks = db.prepare(
    `SELECT body, changed_at FROM tasks WHERE ${IN_PLAY} OR id IN
     (SELECT id FROM tasks WHERE NOT (open = 1 AND json_extract(body, '$.state.kind') = 'queued') ORDER BY changed_at DESC LIMIT ?) ORDER BY id DESC`,
  );
  const addComment = db.prepare('INSERT INTO comments (task_id, at, decision, text) VALUES (?, ?, ?, ?)');
  const readComments = db.prepare('SELECT id, at, decision, text, sent FROM comments WHERE task_id = ? ORDER BY id');
  const dropComment = db.prepare('DELETE FROM comments WHERE id = ? AND task_id = ? AND sent = 0');
  const sendComments = db.prepare('UPDATE comments SET sent = 1 WHERE task_id = ?');

  const tokens = createTokenStore(db, inOneGo);

  /** Tasks saved before they could wait for each other have no `after`. */
  const parse = (row: Record<string, unknown>): Task => ({ after: [], ...JSON.parse(row.body as string) });
  const save = (task: Task, at: number) => {
    saveTask.run(task.id, task.project, Number(isOpen(task)), JSON.stringify(task), at);
    tokens.follow(task, at);
  };
  const log = (id: number, at: number, kind: LineKind, line: HistoryLine) =>
    addHistory.run(id, at, line.step, kind, line.what, line.went, line.why, JSON.stringify(line.proof), line.model ? JSON.stringify(line.model) : null);

  const task = (id: number): Task => {
    const row = oneTask.get(id);
    if (!row) throw new NotAllowed(`There is no task ${id}`);
    return parse(row);
  };
  const openTasks = () => allOpen.all().map(parse);
  const tasksInPlay = () => allInPlay.all().map(parse);

  function change(before: Task, event: TaskEvent, at: number): Task {
    const { id } = before;
    const secrets = secretsOf(before.project);
    const clean = cleanEvent(event, (text) => blankOut(text, secrets));
    if (clean.kind === 'started') {
      const wait = waitsFor(before, tasksInPlay(), limits, at);
      if (wait) throw new NotAllowed(`Task ${id} waits for ${wait}`);
    }
    if (clean.kind === 'linked') {
      const circle = circleProblem(id, clean.after.map((link) => link.task), (other) => task(other).after);
      if (circle) throw new NotAllowed(`${circle}. Nothing changed.`);
    }
    const after = apply(before, clean, at);
    if (after === before) return before;
    save(after, at);
    const line = describe(before, clean, after);
    if (line) log(id, at, clean.kind, line);
    return after;
  }

  const withMessage = (task: Task, words: Words, at: number): Task => ({ ...task, message: { ...words, at } });

  /** Changes a message only while it is still the one you saw. A newer one may have come meanwhile. */
  function withSame(id: number, seen: Message, next: (task: Task) => Task): void {
    inOneGo(() => {
      const now = task(id);
      const { message } = now;
      if (message?.at === seen.at && message.subject === seen.subject) save(next(now), Date.now());
    });
  }

  return {
    agents: createAgentStore(db),
    board: createBoardStore(db),
    looks: createLookStore(db),
    phones: createPhoneStore(db),
    tokens,
    lessons: createLessonStore(db, { inOneGo, parse, clean: (project, text) => blankOut(text, secretsOf(project)) }),
    task,
    openTasks,
    /** Open tasks, and the ended ones that an open task comes after. */
    tasksInPlay,
    nextId: () => nextId.get()!.id as number,

    /** In a full project the task goes into the queue, and so does one that waits for the queue, because it would take up no room. Then its place is not used, because another one can be free when its turn comes. */
    create({ after = [], projectFolder, ...input }: NewTask & { after?: Link[]; projectFolder?: string }, at = Date.now()): Task {
      const secrets = secretsOf(input.project);
      const clean = cleanTask(input, (text) => blankOut(text, secrets));
      return inOneGo(() => {
        const { project, place } = clean;
        const all = tasksInPlay();
        const first = nextInQueue(project, all, limits);
        const held = heldByQueue(after.map((link) => link.task), all);
        const waits = projectIsFull(project, all, limits)
          ?? (held !== undefined ? `It waits for task ${held}, which can not go on before the queue does` : first && `Task ${first.id} came before it and goes first`);
        for (const link of after) task(link.task);
        const id = nextId.get()!.id as number;
        const created = waits
          ? createTask(id, { ...clean, place: { kind: 'none', folder: projectFolder ?? place.folder } }, at, (queueOf(project, all).at(-1)?.state.turn ?? 0) + 1)
          : createTask(id, clean, at);
        save(created, at);
        log(created.id, at, 'created', { step: created.step, what: `Task created${waits ? ' in the queue' : ''}: ${created.title}`, went: null, why: waits ?? '', proof: [] });
        return change(created, { kind: 'linked', after }, at);
      });
    },

    /** Null when it is no longer its turn, for example because the room went to another task while its place was chosen. */
    letIn(id: number, place: Place, at = Date.now()): Task | null {
      return inOneGo(() => {
        const queued = task(id);
        return nextInQueue(queued.project, tasksInPlay(), limits)?.id === id ? change(queued, { kind: 'let-in', place }, at) : null;
      });
    },

    /**
     * `ids` is the whole queue as you put it. A task that left it meanwhile is not sorted, and one that came meanwhile stays behind the others.
     * Nothing happened to the tasks themselves, so it changes neither their history nor when they changed last.
     */
    sortQueue(project: string, ids: number[], at = Date.now()): void {
      inOneGo(() => {
        const queue = queueOf(project, openTasks());
        const sorted = [...new Set(ids)].flatMap((id) => queue.find((task) => task.id === id) ?? []);
        [...sorted, ...queue.filter((task) => !sorted.includes(task))].forEach((task, i) => saveBody.run(JSON.stringify(apply(task, { kind: 'sorted', turn: i + 1 }, at)), task.id));
      });
    },

    record(id: number, event: TaskEvent, at = Date.now()): Task {
      return inOneGo(() => change(task(id), event, at));
    },

    /** Saves both or neither, so your chat always hears of it, also when lgtm stops right after. */
    recordAndTell(id: number, event: TaskEvent, words: (after: Task) => Words, at = Date.now()): Task {
      return inOneGo(() => {
        const after = change(task(id), event, at);
        const next = withMessage(after, words(after), at);
        save(next, at);
        return next;
      });
    },

    putMessage(id: number, words: Words, at = Date.now()): void {
      inOneGo(() => save(withMessage(task(id), words, at), at));
    },

    /** The chat can read a message while lgtm still looks why it did not. A message that was read takes no problem any more. */
    changeMessage(id: number, seen: Message, change: { taken?: Message['taken']; problem: Message['problem'] | undefined }): void {
      const { problem, taken } = change;
      if (!taken && problem === seen.problem) return;
      withSame(id, seen, ({ message, ...rest }) => {
        const { problem: _, ...old } = message!;
        return { ...rest, message: { ...old, ...(taken && { taken }), ...(problem && old.readAt === undefined && { problem }) } };
      });
    },

    /** Your chat has read it. A step of your terminal counts as given only now. Any message will do, because the newest one came after the step began. */
    told(id: number, seen: Message, at = Date.now()): void {
      withSame(id, seen, (now) => {
        const { problem: _, ...old } = now.message!;
        const { state } = now;
        return { ...now, message: { ...old, readAt: at }, ...(state.kind === 'running' && stepOf(now).who === MAIN && { state: { ...state, given: true } }) };
      });
    },

    dropMessage: (id: number, seen: Message) => withSame(id, seen, ({ message: _, ...rest }) => rest),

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

    /** What was seen in each run of the checks, oldest first. */
    allEvidence: (id: number): Evidence[] => taskEvidence.all(id).map((row) => JSON.parse(row.body as string) as Evidence),

    /** The last checks of any task in the project, with the number of that task. */
    lastEvidenceIn(project: string): (Evidence & { task: number }) | null {
      const row = projectEvidence.get(project);
      return row ? { ...(JSON.parse(row.body as string) as Evidence), task: row.task_id as number } : null;
    },

    /** Open tasks with the ones they come after, and the ones that ended lately. */
    recentTasks: (most = 20): { task: Task; changedAt: number }[] =>
      allTasks.all(most).map((row) => ({ task: parse(row), changedAt: row.changed_at as number })),

    comment(id: number, decision: string | null, text: string, at = Date.now()): void {
      const { project } = task(id);
      addComment.run(id, at, decision, blankOut(text, secretsOf(project)));
    },

    comments: (id: number): Comment[] => readComments.all(id).map((row) => ({ ...row, sent: row.sent === 1 }) as Comment),
    dropComment: (id: number, comment: number) => void dropComment.run(comment, id),
    sendComments: (id: number) => void sendComments.run(id),

    setBase(id: number, base: string, at = Date.now()): void {
      inOneGo(() => save({ ...task(id), base }, at));
    },

    /** The last chat that gave a command counts, wherever it is open now. */
    setChat(id: number, chat: ChatRef, at = Date.now()): void {
      inOneGo(() => {
        const current = task(id);
        if (!isDeepStrictEqual(current.chat, chat)) save({ ...current, chat }, at);
      });
    },

    history: (id: number): HistoryRow[] =>
      readHistory.all(id).map(({ model, ...row }) => ({ ...row, proof: JSON.parse(row.proof as string), ...(model !== null && { model: JSON.parse(model as string) }) }) as HistoryRow),

    close: () => db.close(),
  };
}

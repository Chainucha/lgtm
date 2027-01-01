import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
import { attemptIds, attemptsFrom, type Contest, entryOf, isUndecided, MOST_ATTEMPTS } from '../core/contest.ts';
import { circleProblem, type Link } from '../core/links.ts';
import { heldByQueue, type Limits, mateWaits, nextInQueue, projectIsFull, queueOf, waitsFor } from '../core/schedule.ts';
import {
  answerText, apply, type ChatRef, createTask, describe, type HistoryLine, isOpen, type MateEvent, type Message, type NewTask, NotAllowed, stepOf, type Task, type TaskEvent,
} from '../core/task.ts';
import { MAIN } from '../core/loop.ts';
import type { Words } from '../core/message.ts';
import type { HistoryRow, LineKind } from '../core/path.ts';
import type { Place } from '../core/place.ts';
import type { Evidence } from '../core/proof.ts';
import { type Done, laneOf, withMate } from '../core/swarm.ts';
import { AGENT_SCHEMA, createAgentStore } from './agents.ts';
import { createBackups } from './backups.ts';
import { BOARD_SCHEMA, createBoardStore } from './board.ts';
import { CLEARED_SCHEMA, createCleaning } from './cleaning.ts';
import { createLessonStore, GIVEN_SCHEMA, LESSON_SCHEMA, LESSONS_ALONE } from './lessons.ts';
import { createLookStore, LOOK_AGAIN, LOOK_SCHEMA } from './looks.ts';
import { createNumbers, NUMBER_SCHEMA } from './numbers.ts';
import { createPhoneStore, PHONE_SCHEMA } from './phones.ts';
import { blankOut } from './secrets.ts';
import { createSpace } from './space.ts';
import { createStatisticsStore } from './statistics.ts';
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
  // Nothing changes in the tables. An older lgtm knows no contest, and would merge every attempt that you say yes to, so it must not open this.
  'SELECT 1;',
  NUMBER_SCHEMA,
  LESSONS_ALONE,
  CLEARED_SCHEMA,
  // Nothing changes in the tables. An older lgtm knows no swarm, and would take the work of its first agent for all of the work, so it must not open this.
  'SELECT 1;',
];

// An open task, or one that an open task comes after.
const IN_PLAY = "(open = 1 OR id IN (SELECT link.value FROM tasks waiting, json_each(waiting.body, '$.after') link WHERE waiting.open = 1))";

// Only free text is blanked. A secret can equal a project name or a step id, and those must stay whole.
function cleanTask(input: NewTask & Pick<Task, 'contest'>, clean: (text: string) => string): NewTask & Pick<Task, 'contest'> {
  return {
    ...input,
    title: clean(input.title),
    ...(input.handover !== undefined && { handover: clean(input.handover) }),
    decisions: input.decisions.map((decision) => ({ ...decision, text: clean(decision.text) })),
    parts: input.parts.map((part) => ({ ...part, name: clean(part.name) })),
    ...(input.contest && { contest: { ...input.contest, way: clean(input.contest.way) } }),
  };
}

function cleanDone(done: Done, clean: (text: string) => string): Done {
  return {
    ...done, why: clean(done.why), proof: done.proof.map(clean), notDone: done.notDone && done.notDone.map((one) => ({ ...one, text: clean(one.text) })),
    shows: done.shows.map((shows) => ({ ...shows, what: clean(shows.what), ...(shows.name && { name: clean(shows.name) }) })),
  };
}

function cleanEvent(event: TaskEvent, clean: (text: string) => string): TaskEvent {
  switch (event.kind) {
    case 'mate':
      return { ...event, event: cleanEvent(event.event, clean) as MateEvent };
    case 'mate-done':
      return { ...event, done: cleanDone(event.done, clean) };
    case 'own-done':
      return { ...event, done: cleanDone(event.done, clean), ...(event.unsolved !== undefined && { unsolved: clean(event.unsolved) }) };
    case 'files-planned':
      return { ...event, planned: { ...event.planned, shares: event.planned.shares.map((one) => ({ ...one, what: clean(one.what) })), ...(event.planned.problem !== undefined && { problem: clean(event.planned.problem) }) } };
    case 'not-split':
    case 'mate-clashed':
    case 'join-stuck':
      return { ...event, why: clean(event.why) };
    case 'mate-joined':
      return { ...event, ...(event.notInstalled !== undefined && { notInstalled: clean(event.notInstalled) }) };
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
    case 'left-alone':
    case 'swarm-set':
    case 'split':
    case 'mate-cleaned':
      return event;
  }
}

/** `decision` is null for a comment about the whole task. `sent` means it went out with a change request. */
export type Comment = { id: number; at: number; decision: string | null; text: string; sent: boolean };

type Options = { limits: Limits; secretsOf: (project: string) => string[] };

export type Store = ReturnType<typeof openStore>;

export function openStore(file: string, { limits, secretsOf }: Options) {
  const db = new DatabaseSync(file);
  // Some changes of the tables replace one that others name. SQLite takes no change of this inside a transaction.
  db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = OFF;');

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
  db.exec('PRAGMA foreign_keys = ON');

  const oneTask = db.prepare('SELECT body FROM tasks WHERE id = ?');
  const allOpen = db.prepare('SELECT body FROM tasks WHERE open = 1 ORDER BY id');
  // Only few tasks have a swarm, and lgtm asks this once.
  const allSwarms = db.prepare("SELECT body FROM tasks WHERE json_extract(body, '$.swarm.split.mates') IS NOT NULL ORDER BY id");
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
    "SELECT e.task_id, e.body FROM evidence e JOIN tasks t ON t.id = e.task_id WHERE t.project = ? AND coalesce(json_extract(t.body, '$.contest.id'), 0) <> ? ORDER BY e.rowid DESC LIMIT 1",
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
  const numbers = createNumbers(db);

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

  const taskIfThere = (id: number): Task | undefined => {
    const row = oneTask.get(id);
    return row && parse(row);
  };
  /** Without those that you removed. */
  const attemptsIn = (contest: Pick<Contest, 'id' | 'of'>): Task[] => attemptIds(contest).flatMap((id) => taskIfThere(id) ?? []);
  /** A contest has the number of its first attempt, also when you removed that one. */
  const contestNamed = (id: number): Contest | undefined => attemptIds({ id, of: MOST_ATTEMPTS }).map((one) => taskIfThere(one)?.contest).find((contest) => contest?.id === id);
  /** The attempts that still run beside this one. */
  const rivals = (one: Task): Task[] => (one.contest ? attemptsIn(one.contest).filter((other) => other.id !== one.id && isOpen(other)) : []);

  /** An attempt that ended is never ready, so a task that waits for it waits for the one that you picked, or for one that is left. */
  const heirOf = (one: Task): Task | undefined => (one.contest ? attemptsIn(one.contest).find(({ contest }) => contest!.alone) : undefined) ?? rivals(one)[0];
  function standsFor(link: Link): Link {
    const linked = task(link.task);
    const heir = linked.state.kind === 'abandoned' ? heirOf(linked) : undefined;
    return heir ? { ...link, task: heir.id } : link;
  }

  /** Why a task can't wait for these. A contest counts as one task here, because any of its attempts can be the one that the others wait for. */
  function linkProblem({ id, contest }: Task, after: number[]): string | null {
    if (contest && after.some((other) => attemptIds(contest).includes(other))) return `The attempts of one contest can't wait for each other`;
    const afterOf = (other: number) => {
      const seen = task(other);
      return [...new Set((isUndecided(seen) ? attemptsIn(seen.contest!) : [seen]).flatMap((one) => one.after))];
    };
    return (contest && !contest.alone ? attemptIds(contest) : [id]).map((one) => circleProblem(one, after, afterOf)).find((problem) => problem !== null) ?? null;
  }

  /** What one attempt means for the others, in the same transaction. So there is never a second one that you picked. */
  function change(before: Task, event: TaskEvent, at: number): Task {
    const after = changeOne(before, event, at);
    if (after === before || !isUndecided(before)) return after;
    if (after.contest!.alone) for (const rival of rivals(after)) change(task(rival.id), { kind: 'abandoned', why: `You picked attempt ${after.contest!.letter}` }, at);
    if (event.kind !== 'abandoned' || event.all) return after;
    const next = heirOf(after);
    if (!next) return after;
    for (const { id, after: first, afterWhy } of openTasks()) {
      if (!first.includes(after.id)) continue;
      change(task(id), { kind: 'linked', after: [{ task: next.id, why: afterWhy?.[after.id] ?? '' }] }, at);
      change(task(id), { kind: 'unlinked', after: [after.id] }, at);
    }
    if (rivals(after).length === 1) change(task(next.id), { kind: 'left-alone' }, at);
    return after;
  }

  function changeOne(before: Task, event: TaskEvent, at: number): Task {
    const { id } = before;
    const secrets = secretsOf(before.project);
    const clean = cleanEvent(event, (text) => blankOut(text, secrets));
    if (clean.kind === 'started') {
      const wait = waitsFor(before, tasksInPlay(), limits, at);
      if (wait) throw new NotAllowed(`Task ${id} waits for ${wait}`);
    }
    if (clean.kind === 'mate' && clean.event.kind === 'started') {
      const lane = laneOf(before, clean.mate);
      const wait = lane && mateWaits(lane, tasksInPlay(), limits, at);
      if (wait) throw new NotAllowed(`Agent ${clean.mate} of task ${id} waits for ${wait}`);
    }
    if (clean.kind === 'linked') {
      clean.after = clean.after.map(standsFor);
      const circle = linkProblem(before, clean.after.map((link) => link.task));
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

  const lessons = createLessonStore(db, { inOneGo, parse, numbers, clean: (project, text) => blankOut(text, secretsOf(project)) });
  const cleaning = createCleaning(db, {
    parse,
    saveBody: (one) => void saveBody.run(JSON.stringify(one), one.id),
    unlink: (one, from, at) => void change(one, { kind: 'unlinked', after: [from] }, at),
    letGoOfLessons: lessons.letGo,
  });

  return {
    agents: createAgentStore(db),
    backups: createBackups(db, join(dirname(file), 'backup')),
    board: createBoardStore(db),
    looks: createLookStore(db),
    phones: createPhoneStore(db),
    space: createSpace(db, file),
    statistics: createStatisticsStore(db, { parse }),
    tokens,
    lessons,
    cleaning,
    /** All of it or nothing. An error in `work` leaves everything as it was. */
    inOneGo,
    task,
    /** False for a number that no task has, such as one of a removed task. */
    hasTask: (id: number): boolean => oneTask.get(id) !== undefined,
    openTasks,
    /** Every task whose work several agents shared, also those that ended. */
    swarms: () => allSwarms.all().map(parse),
    /** Open tasks, and the ended ones that an open task comes after. */
    tasksInPlay,
    nextId: () => numbers.next('task'),
    /** A branch has this number already, for example after you went back to an older backup. No new task may begin on its work. */
    tasksUpTo: (number: number) => numbers.usedUpTo('task', number),

    /** All attempts of the contest of a task, also those that ended, or only the task itself. */
    attemptsOf: (id: number): Task[] => {
      const contest = taskIfThere(id)?.contest ?? contestNamed(id);
      return contest ? attemptsIn(contest) : [task(id)];
    },

    /**
     * In a full project the task goes into the queue, and so does one that waits for the queue, because it would take up no room. Then its place is not used, because another one can be free when its turn comes.
     * With `attempts` it makes a contest with one task for each of them, all or none, and gives back the first. `mostAgents` is how many agents may do the work at the same time.
     */
    create({ after = [], projectFolder, attempts, mostAgents, ...input }: NewTask & { after?: Link[]; projectFolder?: string; attempts?: { way: string; place: Place }[]; mostAgents?: number }, at = Date.now()): Task {
      const secrets = secretsOf(input.project);
      const clean = cleanTask(input, (text) => blankOut(text, secrets));
      return inOneGo(() => {
        const { project, place } = clean;
        const all = tasksInPlay();
        const queued = nextInQueue(project, all, limits);
        const held = heldByQueue(after.map((link) => link.task), all);
        const waits = projectIsFull(project, all, limits)
          ?? (held !== undefined ? `It waits for task ${held}, which can not go on before the queue does` : queued && `Task ${queued.id} came before it and goes first`);
        for (const link of after) task(link.task);
        const id = numbers.take('task', attempts?.length);
        const turn = waits ? (queueOf(project, all).at(-1)?.state.turn ?? 0) + 1 : undefined;
        const each: { id: number; place: Place; contest?: Contest }[] = attempts ? attemptsFrom(id, attempts.map(({ way }) => way)).map((one, i) => ({ id: id + i, contest: one, place: attempts[i]!.place })) : [{ id, place }];
        const [first] = each.map(({ id, ...own }) => {
          const wanted = cleanTask({ ...clean, ...own, ...(waits && { place: { kind: 'none', folder: projectFolder ?? place.folder } }) }, (text) => blankOut(text, secrets));
          const created = createTask(id, wanted, at, turn);
          save(created, at);
          log(id, at, 'created', { step: created.step, what: `Task created${own.contest ? ` as attempt ${own.contest.letter} of ${own.contest.of}` : ''}${waits ? ' in the queue' : ''}: ${created.title}`, went: null, why: waits ?? '', proof: [] });
          return change(mostAgents === undefined ? created : change(created, { kind: 'swarm-set', most: mostAgents }, at), { kind: 'linked', after }, at);
        });
        return first!;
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
     * `ids` is the whole queue as you put it. The number of a contest stands for its attempts, also when the one with that number ended. A task that left it meanwhile is not sorted, and one that came meanwhile stays behind the others.
     * Nothing happened to the tasks themselves, so it changes neither their history nor when they changed last.
     */
    sortQueue(project: string, ids: number[], at = Date.now()): void {
      inOneGo(() => {
        const queue = queueOf(project, openTasks());
        const sorted = [...new Set(ids.flatMap((id) => queue.filter((one) => one.id === id || entryOf(one) === id).map(entryOf)))].flatMap((entry) => queue.filter((one) => entryOf(one) === entry));
        [...sorted, ...queue.filter((task) => !sorted.includes(task))].forEach((task, i) => saveBody.run(JSON.stringify(apply(task, { kind: 'sorted', turn: i + 1 }, at)), task.id));
      });
    },

    record(id: number, event: TaskEvent, at = Date.now()): Task {
      return inOneGo(() => change(task(id), event, at));
    },

    /** Ends every attempt of a contest that still runs, or only the task itself. */
    abandonAll(id: number, why: string, at = Date.now()): void {
      inOneGo(() => [task(id), ...rivals(task(id))].filter(isOpen).forEach((one) => change(one, { kind: 'abandoned', why, all: true }, at)));
    },

    /** Saves all of these or none, and gives back the first task. */
    recordAll(events: { id: number; event: TaskEvent }[], at = Date.now()): Task {
      return inOneGo(() => events.map(({ id, event }) => change(task(id), event, at))[0]!);
    },

    /** The commit that every attempt of a contest begins at. The first one that asks decides for all. */
    beginAt(id: number, commit: string, at = Date.now()): string {
      return inOneGo(() => {
        const { contest } = task(id);
        if (!contest || contest.from) return contest?.from ?? commit;
        for (const one of attemptsIn(contest)) save({ ...one, contest: { ...one.contest!, from: commit } }, at);
        return commit;
      });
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

    /** A sign of life from the agent on this step, or from another one of its swarm. It changes no history. */
    heard(id: number, waiting = false, at = Date.now(), mate?: number): void {
      inOneGo(() => {
        const current = task(id);
        if (mate !== undefined) {
          const { state } = laneOf(current, mate) ?? {};
          if (state?.kind === 'running') save(withMate(current, mate, (one) => ({ ...one, state: { ...state, heardAt: at, waiting } })), at);
          return;
        }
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

    /** The last checks of any task in the project, with the number of that task. `contest` is one to leave out, because its attempts hear nothing of each other. */
    lastEvidenceIn(project: string, contest = -1): (Evidence & { task: number }) | null {
      const row = projectEvidence.get(project, contest);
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

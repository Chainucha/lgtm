import { existsSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { READY_MADE } from '../core/ready-made.ts';
import type { NewTask } from '../core/task.ts';
import type { FoundCopy, OwnFile } from '../folders/copy.ts';
import { openStore, type Store } from '../store/store.ts';
import { FileChanged } from '../store/whole-file.ts';
import { type Chosen, createDatabase, type Database } from './database.ts';
import type { Copies, Removal } from './removal.ts';

const input: NewTask = { project: 'shop', title: 'Filter', decisions: [], parts: [], loop: READY_MADE.build!, chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: 'C:/shop' } };

const DAY = 24 * 3_600_000;
const now = Date.now();

let home: string;
let store: Store;
let database: Database;
let wiki: string | null;
let works: number[];
let copy: FoundCopy | null;
let removedCopies: number[];
let agreedTo: OwnFile[];
let noBranch: boolean;

const copies: Copies = {
  of: async () => copy,
  remove: async ({ id }, agreed) => void (copy && removedCopies.push(id), agreedTo = agreed, copy = null),
  hasBranch: async () => !noBranch,
};

function open(): void {
  store = openStore(join(home, 'lgtm.db'), { limits: { agentsAtOnce: 9, openTasksPerProject: () => 99 }, secretsOf: () => [] });
  database = createDatabase({ home, store, wiki: () => wiki, isChecking: () => false, worksOn: (task) => works.includes(task), copies });
}
/** Puts files into the proof folder of a task, such as `1/now-1-phone.png`. */
function proof(task: number, ...names: string[]): void {
  for (const name of names) {
    const path = join(home, 'proof', String(task), name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, '12345');
  }
}
const picturesOf = (task: number) => {
  const folder = join(home, 'proof', String(task));
  return existsSync(folder) ? readdirSync(folder, { recursive: true }).filter((name) => String(name).endsWith('.png')).length : 0;
};
/** A task that ended so many days ago. */
function ended(days: number, more: Partial<NewTask> = {}): number {
  const { id } = store.create({ ...input, ...more }, now - (days + 1) * DAY);
  store.record(id, { kind: 'started' }, now - (days + 1) * DAY);
  store.record(id, { kind: 'abandoned', why: 'not needed' }, now - days * DAY);
  return id;
}
/** The whole list, as the page shows it, without what it only proposes. */
function seen(): Chosen {
  const { pictures, lessons } = database.read().prune;
  return { pictures: pictures.map(({ task, pictures: n }) => ({ task, pictures: n })), lessons: lessons.filter(({ unused }) => !unused).map(({ id, state }) => ({ id, state })) };
}
function learn(text: string, task: number, at = now): number {
  store.lessons.learned([store.task(task)], { lessons: [{ kind: 'keep', text, cause: null, task, line: null }], changes: [] }, at);
  return store.lessons.all()[0]!.id;
}
const lessonIds = () => store.lessons.all().map(({ id }) => id);
const backups = () => (existsSync(join(home, 'backup')) ? readdirSync(join(home, 'backup')) : []);

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-database-'));
  [wiki, works, copy, removedCopies, noBranch] = [null, [], null, [], false];
  open();
});
afterEach(() => store.close());

test('the page says what takes room, with what somebody else put beside the backups', () => {
  expect(database.read().size).toMatchObject({ tasks: 0, pictures: { files: 0 }, proof: { files: 0 }, backups: 0 });
  const { id } = store.create(input);
  proof(id, '1/now-1-phone.png', '1/now-1-desktop.png', '1/1-tests.log');
  const made = database.backup();
  writeFileSync(join(home, 'backup', 'mine.zip'), '1234567');
  const { size, backups: seen } = database.read();
  expect(size).toMatchObject({ tasks: 1, pictures: { files: 2, bytes: 10 }, proof: { files: 1, bytes: 5 }, backups: made.bytes + 7 });
  expect(size.database).toBeGreaterThan(4096);
  expect(seen).toEqual({ folder: join(home, 'backup'), last: [made], all: 1 });
});

test('a backup that you ask for and that fails says why', () => {
  writeFileSync(join(home, 'backup'), 'a file');
  expect(() => database.backup()).toThrow('lgtm could not make a backup.');
});

test('only the pictures of tasks that ended over 30 days ago are in the list, and only those go', () => {
  const [old, young] = [ended(31), ended(29)];
  const open = store.create(input, now - 90 * DAY).id;
  const noPictures = ended(40);
  for (const id of [old, young, open]) proof(id, '1/now-1-phone.png', '1/now-1-desktop.png', '1/1-tests.log');
  proof(noPictures, '1/1-tests.log');
  // A message that your chat read later changes the task, and not when it ended.
  store.putMessage(old, { subject: 's', body: 'b' });
  expect(database.read().prune).toEqual({ pictures: [{ task: old, title: 'Filter', project: 'shop', endedAt: now - 31 * DAY, pictures: 2, bytes: 10 }], lessons: [] });

  const before = store.history(old);
  expect(database.prune(seen())).toEqual({ pictures: 2, lessons: 0, left: 0, backup: backups()[0] });
  expect([old, young, open].map(picturesOf)).toEqual([0, 2, 2]);
  expect(readdirSync(join(home, 'proof', String(old), '1'))).toEqual(['1-tests.log']);
  expect(store.history(old)).toEqual(before);
  expect(store.cleaning.picturesDeletedAt(old)).toBeGreaterThanOrEqual(now);
  expect([store.cleaning.picturesDeletedAt(young), database.read().prune.pictures]).toEqual([null, []]);
});

test('what you take out of the list stays', () => {
  const [one, other] = [ended(31), ended(32)];
  for (const id of [one, other]) proof(id, '1/now-1-phone.png');
  database.prune({ pictures: [{ task: other, pictures: 1 }], lessons: [] });
  expect([one, other].map(picturesOf)).toEqual([1, 0]);
  expect(() => database.prune({ pictures: [], lessons: [] })).toThrow('You chose nothing');
});

test('when the list changed after you saw it, nothing is deleted, and nothing is backed up either', () => {
  const id = ended(31);
  const lesson = learn('Old words', id);
  store.lessons.choose(lesson, 'rejected');
  proof(id, '1/now-1-phone.png');
  const chosen = seen();
  const refused = (what: Chosen) => {
    expect(() => database.prune(what)).toThrow(FileChanged);
    expect([picturesOf(id), lessonIds(), backups()]).toEqual([picturesOf(id), [lesson], []]);
    expect(store.cleaning.waiting()).toEqual([]);
  };
  proof(id, '2/now-1-phone.png');
  refused(chosen);
  expect(picturesOf(id)).toBe(2);
  // You took the rejection back on another device.
  store.lessons.choose(lesson, 'in use');
  refused({ pictures: [], lessons: chosen.lessons });
  // A task or lesson that is not in the list at all, such as one that is open.
  refused({ pictures: [{ task: store.create(input).id, pictures: 1 }], lessons: [] });
  refused({ pictures: [], lessons: [{ id: 99, state: 'rejected' }] });
  // What came meanwhile stands in the new list, and was not chosen.
  store.lessons.choose(lesson, 'rejected');
  database.prune({ pictures: [{ task: id, pictures: 2 }], lessons: [] });
  expect([picturesOf(id), lessonIds()]).toEqual([0, [lesson]]);
});

test('the list is compared once more in the same transaction that deletes, so a change during the backup counts too', () => {
  const id = ended(31);
  proof(id, '1/now-1-phone.png');
  const chosen = seen();
  const { make } = store.backups;
  store.backups.make = (at) => {
    proof(id, '2/now-1-phone.png');
    return make(at);
  };
  expect(() => database.prune(chosen)).toThrow('nothing was deleted');
  expect([picturesOf(id), store.cleaning.waiting(), store.cleaning.picturesDeletedAt(id)]).toEqual([2, [], null]);
});

test('without a backup nothing is deleted, and the page says why', () => {
  const id = ended(31);
  const lesson = learn('Old words', id);
  store.lessons.choose(lesson, 'rejected');
  proof(id, '1/now-1-phone.png');
  writeFileSync(join(home, 'backup'), 'a file stands where the folder should be');
  expect(() => database.prune(seen())).toThrow(/Nothing was deleted, because lgtm could not make a backup first\. .+/);
  expect([picturesOf(id), lessonIds(), store.cleaning.waiting()]).toEqual([1, [lesson], []]);
});

test('the backup holds what was there right before', () => {
  const id = ended(31);
  const lesson = learn('Old words', id);
  store.lessons.choose(lesson, 'rejected');
  const { backup } = database.prune(seen());
  expect(lessonIds()).toEqual([]);
  const db = new DatabaseSync(join(home, 'backup', backup), { readOnly: true });
  expect(db.prepare('SELECT id, text, state FROM lessons').all()).toEqual([{ id: lesson, text: 'Old words', state: 'rejected' }]);
  db.close();
});

test('when lgtm stops after the rows and before the files, the files go at the next start, and only those', () => {
  const [old, other] = [ended(31), ended(32)];
  for (const id of [old, other]) proof(id, '1/now-1-phone.png', '1/1-tests.log');
  // As far as it got.
  store.inOneGo(() => store.cleaning.clearPictures(old, now));
  store.close();
  open();
  expect(picturesOf(old)).toBe(1);
  expect(database.deleteFiles()).toBe(0);
  expect([picturesOf(old), picturesOf(other), existsSync(join(home, 'proof', String(old), '1', '1-tests.log'))]).toEqual([0, 1, true]);
  // Nothing is left to do, so pictures that come there later are safe.
  proof(old, '2/now-1-phone.png');
  database.deleteFiles();
  expect(picturesOf(old)).toBe(1);
});

test('nothing behind a junction is in the list or goes, whatever stands in a proof folder', () => {
  const [plain, whole] = [ended(31), ended(32)];
  const outside = mkdtempSync(join(tmpdir(), 'lgtm-outside-'));
  mkdirSync(join(outside, '1'));
  for (const name of ['now-1-phone.png', '1/now-1-phone.png']) writeFileSync(join(outside, name), 'mine');
  proof(plain, '1/now-1-phone.png');
  symlinkSync(outside, join(home, 'proof', String(plain), '2'), 'junction');
  symlinkSync(outside, join(home, 'proof', String(whole)), 'junction');
  expect(seen().pictures).toEqual([{ task: plain, pictures: 1 }]);
  database.prune(seen());
  // Not even when a row of the database asks for it.
  store.inOneGo(() => store.cleaning.clearPictures(whole, now));
  expect(database.deleteFiles()).toBe(1);
  expect(readdirSync(outside, { recursive: true })).toHaveLength(3);
  expect(existsSync(join(home, 'proof', String(plain), '1', 'now-1-phone.png'))).toBe(false);
});

test('the pictures of an attempt stay while another attempt of its contest goes on', () => {
  const place = { kind: 'none', folder: 'C:/shop' } as const;
  const { id } = store.create({ ...input, attempts: [{ way: '', place }, { way: '', place }] }, now - 90 * DAY);
  store.record(id, { kind: 'abandoned', why: 'no good' }, now - 80 * DAY);
  proof(id, '1/now-1-phone.png');
  expect(seen().pictures).toEqual([]);
  store.record(id + 1, { kind: 'abandoned', why: 'neither' }, now - 70 * DAY);
  expect(seen().pictures).toEqual([{ task: id, pictures: 1 }]);
});

test('a rejected or outdated lesson goes once the wiki has heard of it, and without a wiki at once', () => {
  const id = ended(1);
  const [used, rejected, outdated, unheard] = ['One', 'Two', 'Three', 'Four'].map((text) => learn(text, id)) as [number, number, number, number];
  store.lessons.told([rejected, outdated, unheard].map((lesson) => ({ lesson, state: 'in use' as const })));
  for (const lesson of [rejected, unheard]) store.lessons.choose(lesson, 'rejected');
  store.lessons.learned([store.task(id)], { lessons: [], changes: [{ lesson: outdated, text: null, cause: null, task: id, line: null }] });
  wiki = 'C:/wiki';
  expect(seen().lessons).toEqual([]);
  store.lessons.told([{ lesson: rejected, state: 'rejected' }, { lesson: outdated, state: 'out of date' }]);
  expect(seen().lessons).toEqual([{ id: rejected, state: 'rejected' }, { id: outdated, state: 'out of date' }]);
  database.prune(seen());
  expect(lessonIds()).toEqual([unheard, used]);
  wiki = null;
  expect(seen().lessons).toEqual([{ id: unheard, state: 'rejected' }]);
  // Its number never comes back, because the wiki knows a lesson only by that.
  database.prune(seen());
  expect(learn('Five', id)).toBe(unheard + 1);
});

test('a lesson whose words changed after the wiki heard it, and that you then reject, is still to be told', () => {
  const id = ended(1);
  const lesson = learn('One', id);
  wiki = 'C:/wiki';
  store.lessons.told([{ lesson, state: 'in use' }]);
  store.lessons.learned([store.task(id)], { lessons: [], changes: [{ lesson, text: 'In other words', cause: null, task: id, line: null }] });
  store.lessons.choose(lesson, 'rejected');
  expect([store.lessons.untold().map((one) => one.id), seen().lessons]).toEqual([[lesson], []]);
});

/** A lesson from long ago, and as many tasks as it needs that ran without it since then. */
function unusedLesson(tasks: number): number {
  const first = ended(200);
  const lesson = learn('Nobody needs this', first, now - 200 * DAY);
  const other = learn('Another one', first, now - 200 * DAY);
  store.lessons.given({ task: first, run: 1, step: 'plan' }, store.lessons.all().filter((one) => one.id === other), now - 150 * DAY);
  for (let i = 0; i < tasks; i++) ended(10);
  store.lessons.given({ task: first, run: 2, step: 'plan' }, store.lessons.all().filter((one) => one.id === other), now - 10 * DAY);
  return lesson;
}

test('a lesson in use that no task got for 90 days is only proposed, with what it was given to', () => {
  const lesson = unusedLesson(10);
  const proposed = () => database.read().prune.lessons;
  expect(proposed()).toMatchObject([{ id: lesson, state: 'in use', unused: true, given: null }]);
  expect(seen().lessons).toEqual([]);
  store.lessons.given({ task: 1, run: 3, step: 'plan' }, store.lessons.all().filter((one) => one.id === lesson), now - 100 * DAY);
  expect(proposed()).toMatchObject([{ id: lesson, given: { tasks: 1, reworked: 0 } }]);
  store.lessons.given({ task: 1, run: 4, step: 'plan' }, store.lessons.all().filter((one) => one.id === lesson), now - 80 * DAY);
  expect(proposed()).toEqual([]);
});

test('a lesson is not proposed in a quiet project, while the wiki has not heard of it, or when lgtm only began to keep who got one', () => {
  const lesson = unusedLesson(9);
  const ids = () => database.read().prune.lessons.map(({ id }) => id);
  expect(ids()).toEqual([]);
  for (let i = 0; i < 9; i++) ended(5, { project: 'blog' });
  expect(ids()).toEqual([]);
  ended(5);
  expect(ids()).toEqual([lesson]);
  wiki = 'C:/wiki';
  expect(ids()).toEqual([]);
  store.lessons.told([{ lesson, state: 'in use' }]);
  expect(ids()).toEqual([lesson]);
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  db.exec(`DELETE FROM lessons_given WHERE at < ${now - 20 * DAY}`);
  expect(ids()).toEqual([]);
  db.exec('DELETE FROM lessons_given');
  db.close();
  expect(ids()).toEqual([]);
});

test('the database gets smaller after much was deleted, and the order of what lgtm saw stays', () => {
  const [one, other] = [ended(31), ended(31)];
  for (const id of [other, one]) store.saveEvidence(id, { run: 1, at: id, version: 'v', steady: true, checks: [], shows: [] });
  const size = () => database.read().size.database;
  const many = Array.from({ length: 400 }, () => learn('x'.repeat(5_000), one));
  for (const lesson of many) store.lessons.choose(lesson, 'rejected');
  const before = size();
  database.prune(seen());
  expect(size()).toBeLessThan(before / 4);
  expect(store.lastEvidenceIn('shop')?.task).toBe(one);
});

/** What the question named, as the page sends it back. */
async function askedFor(id: number): Promise<Removal> {
  const { lines, comments, pictures, files, copy, after } = await database.removal(id);
  return { lines, comments, pictures, files, copy, after };
}
/** How many rows name this task, in every table that can. */
function rowsOf(id: number): Record<string, number> {
  const db = new DatabaseSync(join(home, 'lgtm.db'), { readOnly: true });
  const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map(({ name }) => name as string);
  const counts = tables.flatMap((table) => {
    const columns = db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all().map(({ name }) => name as string);
    const column = table === 'tasks' ? 'id' : columns.find((name) => name === 'task_id');
    return column ? [[table, db.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${column} = ?`).get(id)!.n as number] as const] : [];
  });
  db.close();
  return Object.fromEntries(counts.filter(([, n]) => n > 0));
}

test('the question names what goes and what stays, and your yes removes everything about the task but its lessons', async () => {
  const [id, other] = [ended(3), ended(2)];
  const lesson = learn('Worth keeping', id);
  store.lessons.given({ task: id, run: 1, step: 'plan' }, store.lessons.all());
  for (const task of [id, other]) {
    proof(task, '1/now-1-phone.png', '1/1-tests.log', 'notes.txt');
    store.comment(task, null, 'Larger letters');
    store.looks.save(task, 'd1', 'p');
    store.saveEvidence(task, { run: 1, at: 1, version: 'v', steady: true, checks: [], shows: [] });
  }
  store.board.move({ view: 'team', card: `task ${id}`, x: 1, y: 2 });
  copy = { folder: 'C:/shop.worktrees/task-1', risk: null, unsaved: [], own: [] };
  const before = rowsOf(other);
  expect(await database.removal(id)).toEqual({ title: 'Filter', lines: store.history(id).length, comments: 1, pictures: 1, files: 2, bytes: 15, copy: { folder: 'C:/shop.worktrees/task-1', own: [] }, after: [], lessons: 1, branch: `lgtm/task-${id}` });

  expect(await database.remove(id, await askedFor(id))).toEqual({ backup: backups()[0], left: false });
  // A lesson names its task, and no other row does.
  expect(rowsOf(id)).toEqual({ lessons: 1 });
  expect([removedCopies, existsSync(join(home, 'proof', String(id)))]).toEqual([[id], false]);
  expect(rowsOf(other)).toEqual(before);
  expect([picturesOf(other), store.board.read().places]).toEqual([1, []]);
  expect(store.lessons.uses().get(lesson)).toEqual({ tasks: 1, reworked: 0 });
  expect(store.create(input).id).toBe(other + 1);
  await expect(database.removal(id)).rejects.toThrow(`There is no task ${id}`);
});

test('the tokens of a chat that worked for another task too stay for that one', async () => {
  const chats = { alone: { id: 'alone', pid: 1 }, shared: { id: 'shared', pid: 2 } };
  const [id, other, lone] = (['shared', 'shared', 'alone'] as const).map((chat) => ended(3, { chat: chats[chat] })) as [number, number, number];
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  for (const [task, chat] of [[id, 'shared'], [other, 'shared'], [lone, 'alone']] as const) db.prepare("INSERT INTO token_spans (task_id, run, step, who, chat, from_at, to_at) VALUES (?, 1, 'plan', 'you', ?, 1, 9)").run(task, chat);
  for (const chat of ['shared', 'alone']) {
    db.prepare("INSERT INTO token_messages (chat, message, at, model, input, write_5m, write_1h, read, output) VALUES (?, ?, 5, 'opus', 1, 1, 1, 1, 1)").run(chat, `m-${chat}`);
    db.prepare('INSERT INTO token_files (file, chat, read_to) VALUES (?, ?, 7)').run(`${chat}.jsonl`, chat);
  }
  const left = () => [db.prepare('SELECT DISTINCT chat FROM token_messages ORDER BY chat').all(), db.prepare('SELECT chat FROM token_files ORDER BY chat').all()].map((rows) => rows.map(({ chat }) => chat));
  await database.remove(id, await askedFor(id));
  expect(left()).toEqual([['alone', 'shared'], ['alone', 'shared']]);
  await database.remove(lone, await askedFor(lone));
  expect(left()).toEqual([['shared'], ['shared']]);
  db.close();
});

test('a task that others come after is named first, and then none of them names it any more', async () => {
  const [id, keeps] = [ended(3), ended(3)];
  const waits = store.create({ ...input, after: [{ task: id, why: 'needs the filter' }, { task: keeps, why: 'and this' }] }).id;
  const over = store.create({ ...input, after: [{ task: id, why: 'the same' }] }).id;
  store.record(over, { kind: 'abandoned', why: 'no' });
  const asked = await askedFor(id);
  expect(asked.after).toEqual([waits]);
  await database.remove(id, asked);
  expect(store.task(waits)).toMatchObject({ after: [keeps], afterWhy: { [keeps]: 'and this' } });
  expect(store.history(waits).at(-1)!.what).toContain(`No longer waits for task ${id}`);
  expect(store.task(over).after).toEqual([]);
  expect(JSON.stringify([store.task(waits), store.task(over)])).not.toContain('needs the filter');
});

/** Tries it without the question and then from what the page would have sent. Everything must be there after that. */
async function refused(id: number, why: string | RegExp, asked?: Removal): Promise<void> {
  const before = rowsOf(id);
  const files = picturesOf(id);
  if (!asked) await expect(database.removal(id)).rejects.toThrow(why);
  await expect(database.remove(id, asked ?? { lines: store.history(id).length, comments: 0, pictures: files, files: 0, copy: null, after: [] })).rejects.toThrow(why);
  expect([rowsOf(id), picturesOf(id), removedCopies]).toEqual([before, files, []]);
}

test('a task that is open is never removed', async () => {
  const { id } = store.create(input);
  proof(id, '1/now-1-phone.png');
  await refused(id, `Task ${id} is still open`);
  expect(backups()).toEqual([]);
});

test('a task whose copy has unsaved work or commits on no branch, or whose copy nobody can look at, is not removed', async () => {
  const id = ended(3);
  copy = { folder: 'C:/copy', risk: null, unsaved: ['a.ts', 'b.ts', 'c.ts', 'd.ts', 'e.ts', 'f.ts', '.env'], own: [] };
  await refused(id, 'C:/copy has unsaved work: a.ts, b.ts, c.ts, d.ts, e.ts and 2 more. Commit it or throw it away first');
  copy = { folder: 'C:/copy', risk: 'C:/copy has commits that are on no branch', unsaved: [], own: [] };
  await refused(id, 'C:/copy has commits that are on no branch');
  copies.of = async () => { throw new Error('There is no project "shop"'); };
  await refused(id, `lgtm can't tell whether the copy of task ${id} has unsaved work. There is no project "shop"`);
  copies.of = async () => copy;
});

test('a task that the adviser reads, or writes about in the wiki, is not removed, and another one is', async () => {
  const [id, other] = [ended(3), ended(3)];
  for (const [stage, says] of [['lessons', 'reads'], ['wiki', 'writes about']] as const) {
    store.lessons.setLearning({ kind: 'running', stage, tasks: [id], ...(stage === 'wiki' && { telling: [] }), at: 1, given: true } as never);
    await refused(id, `The adviser ${says} task ${id} now`);
  }
  await database.remove(other, await askedFor(other));
  store.lessons.setLearning(null);
  await database.remove(id, await askedFor(id));
  expect([store.hasTask(id), store.hasTask(other)]).toEqual([false, false]);
});

test('a task whose checks still stop is not removed', async () => {
  const id = ended(0);
  works = [id];
  await refused(id, `lgtm still ends its work on task ${id}`);
});

test('a task with a link in its proof folder is not removed, and nothing behind the link goes', async () => {
  const id = ended(3);
  const outside = mkdtempSync(join(tmpdir(), 'lgtm-outside-'));
  writeFileSync(join(outside, 'mine.txt'), 'mine');
  proof(id, '1/now-1-phone.png');
  symlinkSync(outside, join(home, 'proof', String(id), 'elsewhere'), 'junction');
  await refused(id, 'is a link to another place');
  expect(readdirSync(outside)).toEqual(['mine.txt']);
});

test('an attempt of a contest is removed only after the contest is decided', async () => {
  const place = { kind: 'none', folder: 'C:/shop' } as const;
  const { id } = store.create({ ...input, attempts: [{ way: '', place }, { way: '', place }, { way: '', place }] });
  store.record(id, { kind: 'abandoned', why: 'no good' });
  await refused(id, 'You did not decide this contest yet');
  // The last one goes on alone.
  store.record(id + 1, { kind: 'abandoned', why: 'no good either' });
  await database.remove(id, await askedFor(id));
  await refused(id + 2, 'is still open');
  expect(store.attemptsOf(id).map((one) => one.id)).toEqual([id + 1, id + 2]);
});

test('when something changed after the question, or the copy did, the task stays', async () => {
  const id = ended(3);
  const asked = await askedFor(id);
  for (const change of [() => proof(id, '1/now-1-phone.png'), () => store.comment(id, null, 'One more'), () => store.create({ ...input, after: [{ task: id, why: 'x' }] })]) {
    change();
    await refused(id, 'Something changed in task', asked);
  }
  const again = await askedFor(id);
  copy = { folder: 'C:/copy', risk: null, unsaved: [], own: [] };
  await refused(id, 'The copy of task', again);
  expect(backups()).toEqual([]);
});

test('files that Git ignores and only the copy has are named first, and go only as you saw them', async () => {
  const id = ended(3);
  const own = [{ name: 'data/shop.sqlite', bytes: 9 }];
  copy = { folder: 'C:/copy', risk: null, unsaved: [], own };
  const asked = await askedFor(id);
  expect(asked.copy).toEqual({ folder: 'C:/copy', own });
  for (const now of [[...own, { name: 'notes.txt', bytes: 1 }], [{ name: 'data/shop.sqlite', bytes: 10 }]]) {
    copy = { folder: 'C:/copy', risk: null, unsaved: [], own: now };
    await refused(id, 'The copy of task', asked);
  }
  copy = { folder: 'C:/copy', risk: null, unsaved: [], own };
  await database.remove(id, asked);
  expect([removedCopies, agreedTo]).toEqual([[id], own]);
});

test('without a backup the task and its copy stay', async () => {
  const id = ended(3);
  copy = { folder: 'C:/copy', risk: null, unsaved: [], own: [] };
  const asked = await askedFor(id);
  writeFileSync(join(home, 'backup'), 'a file');
  await refused(id, 'Nothing was deleted, because lgtm could not make a backup first', asked);
});

test('a copy that could not be deleted keeps the task', async () => {
  const id = ended(3);
  copy = { folder: 'C:/copy', risk: null, unsaved: [], own: [] };
  const { remove } = copies;
  copies.remove = async () => { throw new Error('a file is busy'); };
  await refused(id, `Task ${id} stays, because its copy could not be deleted. a file is busy`, await askedFor(id));
  copies.remove = remove;
});

test('when something changes while the copy is deleted, the page says that the copy is gone and the task stayed', async () => {
  const { remove } = copies;
  const changes = [
    [(id: number) => void store.comment(id, null, 'One more'), (id: number) => `Something changed in task ${id} while lgtm deleted its copy`],
    [(id: number) => void works.push(id), (id: number) => `lgtm still ends its work on task ${id}. Try again in a moment`],
  ] as const;
  for (const [change, why] of changes) {
    const id = ended(3);
    copy = { folder: 'C:/copy', risk: null, unsaved: [], own: [] };
    const asked = await askedFor(id);
    copies.remove = async (task, agreed) => {
      await remove(task, agreed);
      change(id);
    };
    const said = await database.remove(id, asked).then(() => '', (error: Error) => error.message);
    expect(said).toBe(`${why(id)}. The copy C:/copy is gone, and the task stayed. Look at it once more`);
    expect([store.hasTask(id), removedCopies.at(-1)]).toEqual([true, id]);
  }
  copies.remove = remove;
});

test('the files of a removed task go at the next start when lgtm stopped before that, and never those of a task that is there', async () => {
  const [id, other] = [ended(3), ended(3)];
  for (const task of [id, other]) proof(task, '1/now-1-phone.png', '1/1-tests.log');
  store.inOneGo(() => store.cleaning.remove(id, now));
  store.close();
  // A row about a task that is there, for example after somebody put an older database back.
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  db.prepare("INSERT INTO cleared (task_id, what, at) VALUES (?, 'task', 1)").run(other);
  db.close();
  open();
  expect(database.deleteFiles()).toBe(0);
  expect([existsSync(join(home, 'proof', String(id))), picturesOf(other), store.cleaning.waiting()]).toEqual([false, 1, []]);
});

test('no row can lead out of the proof folder', () => {
  mkdirSync(join(home, 'keep'));
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  db.exec("INSERT INTO cleared (task_id, what, at) VALUES (-1, 'task', 1), (0, 'task', 1)");
  expect(() => db.exec("INSERT INTO cleared (task_id, what, at) VALUES ('../keep', 'task', 1)")).toThrow();
  db.close();
  database.deleteFiles();
  expect(existsSync(join(home, 'keep'))).toBe(true);
});

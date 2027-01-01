import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { READY_MADE } from '../core/ready-made.ts';
import type { NewTask } from '../core/task.ts';
import { openStore, type Store } from './store.ts';

const options = { limits: { agentsAtOnce: 2, openTasksPerProject: () => 9 }, secretsOf: () => [] };
const input: NewTask = { project: 'shop', title: 'Filter', decisions: [], parts: [], loop: READY_MADE.build!, chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: 'C:/shop' } };
const AT = new Date(2027, 0, 2, 3, 4, 5).getTime();
let home: string;
let folder: string;
let store: Store;

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-backup-'));
  folder = join(home, 'backup');
  store = openStore(join(home, 'lgtm.db'), options);
});
afterEach(() => store.close());

test('a backup is a whole database that opens as it was then, and lgtm goes on in its own', () => {
  const { id } = store.create(input);
  store.record(id, { kind: 'started' });
  const before = [store.task(id), store.history(id)];
  const made = store.backups.make(AT);
  expect(made).toMatchObject({ name: 'lgtm-2027-01-02-030405.db', bytes: readFileSync(join(folder, made.name)).length });
  store.record(id, { kind: 'abandoned', why: 'not needed' });
  store.create(input);

  const other = mkdtempSync(join(tmpdir(), 'lgtm-restored-'));
  writeFileSync(join(other, 'lgtm.db'), readFileSync(join(folder, made.name)));
  const restored = openStore(join(other, 'lgtm.db'), options);
  expect([restored.task(id), restored.history(id)]).toEqual(before);
  expect(restored.nextId()).toBe(2);
  restored.close();
  expect(store.nextId()).toBe(3);
});

test('two backups in one second get two names, and nothing else in the folder is touched or counts as one', () => {
  mkdirSync(folder);
  const own = { 'before-the-move.db': 'mine', 'lgtm.db': 'mine too', 'lgtm-2027-01-02-030405.db.zip': 'x' };
  for (const [name, text] of Object.entries(own)) writeFileSync(join(folder, name), text);
  store.backups.make(AT);
  store.backups.make(AT);
  expect(store.backups.list().map(({ name }) => name)).toEqual(['lgtm-2027-01-02-030405-2.db', 'lgtm-2027-01-02-030405.db']);
  for (const [name, text] of Object.entries(own)) expect(readFileSync(join(folder, name), 'utf8')).toBe(text);
  expect(readdirSync(folder)).toHaveLength(5);
});

test('a backup that fails says so, and leaves no half file that looks like one', () => {
  writeFileSync(folder, 'a file stands where the folder should be');
  expect(() => store.backups.make(AT)).toThrow();
  expect(readFileSync(folder, 'utf8')).toBe('a file stands where the folder should be');
});

test('a copy that is not whole is thrown away, and never gets the name of a backup', () => {
  store.create(input);
  store.close();
  // A damaged page in the middle goes along into nothing: the copy stops or its check finds it.
  const file = join(home, 'lgtm.db');
  const db = new DatabaseSync(file);
  const root = db.prepare("SELECT rootpage FROM sqlite_schema WHERE name = 'history'").get()!.rootpage as number;
  const size = db.prepare('PRAGMA page_size').get()!.page_size as number;
  db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  db.close();
  const bytes = readFileSync(file);
  bytes.fill(0xff, (root - 1) * size, root * size);
  writeFileSync(file, bytes);
  store = openStore(file, options);
  expect(() => store.backups.make(AT)).toThrow();
  expect(readdirSync(folder)).toEqual([]);
  expect(store.backups.list()).toEqual([]);
});

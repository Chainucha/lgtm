import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { READY_MADE } from '../core/ready-made.ts';
import type { NewTask } from '../core/task.ts';
import { openStore, type Store } from '../store/store.ts';
import { createDatabase, type Database } from './database.ts';

const input: NewTask = { project: 'shop', title: 'Filter', decisions: [], parts: [], loop: READY_MADE.build!, chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: 'C:/shop' } };

let home: string;
let store: Store;
let database: Database;

function open(): void {
  store = openStore(join(home, 'lgtm.db'), { limits: { agentsAtOnce: 9, openTasksPerProject: () => 99 }, secretsOf: () => [] });
  database = createDatabase({ home, store });
}
/** Puts files into the proof folder of a task, such as `1/now-1-phone.png`. */
function proof(task: number, ...names: string[]): void {
  for (const name of names) {
    const path = join(home, 'proof', String(task), name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, '12345');
  }
}
const backups = () => (existsSync(join(home, 'backup')) ? readdirSync(join(home, 'backup')) : []);

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-database-'));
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

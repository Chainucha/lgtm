import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { openStore } from './store.ts';

const options = { limits: { agentsAtOnce: 2, openTasksPerProject: () => 3 }, secretsOf: () => [] };
const newFile = () => join(mkdtempSync(join(tmpdir(), 'lgtm-board-')), 'lgtm.db');

test('cards and notes are where you left them after a restart', () => {
  const file = newFile();
  const first = openStore(file, options);
  first.board.move({ view: 'project', card: 'task 1', x: 10, y: 20 });
  first.board.move({ view: 'project', card: 'task 1', x: 30, y: 40 });
  first.board.move({ view: 'team', card: 'task 1', x: 5, y: 5 });
  first.board.saveNote({ id: 'n', text: 'first' });
  first.board.saveNote({ id: 'n', text: 'merge the filter first' });
  first.close();
  const again = openStore(file, options);
  expect(again.board.read()).toEqual({
    places: expect.arrayContaining([{ view: 'project', card: 'task 1', x: 30, y: 40 }, { view: 'team', card: 'task 1', x: 5, y: 5 }]),
    notes: [{ id: 'n', text: 'merge the filter first' }],
  });
  again.close();
});

test('tidying one view leaves notes and the other views alone, and a removed note can come back to its place', () => {
  const store = openStore(newFile(), options);
  for (const view of ['project', 'team'] as const) store.board.move({ view, card: 'task 1', x: 1, y: 1 });
  store.board.move({ view: 'project', card: 'note n', x: 7, y: 7 });
  store.board.saveNote({ id: 'n', text: 'x' });
  store.board.move({ view: 'project', card: 'task 2', x: 3, y: 3 });
  store.board.move({ view: 'project', card: 'task 2', x: null, y: null });
  expect(store.board.read().places).toHaveLength(3);
  store.board.tidy('project');
  store.board.dropNote('n');
  expect(store.board.read()).toEqual({ places: expect.arrayContaining([{ view: 'team', card: 'task 1', x: 1, y: 1 }, { view: 'project', card: 'note n', x: 7, y: 7 }]), notes: [] });
  expect(store.board.read().places).toHaveLength(2);
  store.close();
});

test('a database from before the board keeps its tasks', () => {
  const file = newFile();
  const store = openStore(file, options);
  const loop = { adviser: false, steps: [{ id: 'do', name: 'Do', who: 'main', hands_over: 'x', tries: 2 }] };
  store.create({ project: 'p', title: 'old task', decisions: [], parts: [], loop, chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: 'f' } });
  store.close();
  const db = new DatabaseSync(file);
  db.exec('DROP TABLE cleared; DROP TABLE numbers; DROP TABLE token_spans; DROP TABLE token_messages; DROP TABLE token_files; DROP TABLE agents; DROP TABLE lessons_given; DROP TABLE looks; DROP TABLE phones; DROP TABLE board_places; DROP TABLE board_notes; DROP TABLE lessons; DROP TABLE tasks_read; DROP TABLE learning; ALTER TABLE history DROP COLUMN kind; ALTER TABLE history DROP COLUMN model; PRAGMA user_version = 2');
  db.close();
  const again = openStore(file, options);
  expect(again.task(1).title).toBe('old task');
  expect(again.board.read()).toEqual({ places: [], notes: [] });
  again.close();
});

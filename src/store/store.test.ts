import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { findEnvFiles } from '../folders/env-files.ts';
import { READY_MADE } from '../core/ready-made.ts';
import type { NewTask } from '../core/task.ts';
import { addReadyMadeTeams, FileMistake, readProjects, readSettings, readTeam } from './files.ts';
import { readSecrets } from './secrets.ts';
import { openStore, type Store } from './store.ts';

const limits = { agentsAtOnce: 2, openTasksPerProject: 3 };
const input: NewTask = { project: 'shop', title: 'Filter', decisions: [], parts: [], loop: READY_MADE.build!, terminal: 'term', place: { kind: 'normal', folder: 'C:/shop' } };
let home: string;
let store: Store;
let secrets: string[];

const open = () => openStore(join(home, 'lgtm.db'), { limits, secretsOf: () => secrets });

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-store-'));
  secrets = [];
  store = open();
});
afterEach(() => store.close());

test('a task continues at the same step after the store is opened again', () => {
  const { id } = store.create(input);
  store.record(id, { kind: 'started' });
  store.record(id, { kind: 'passed', run: 1, why: 'covers all', proof: ['plan.md'] });
  const before = store.record(id, { kind: 'started' });
  store.close();
  store = open();
  expect(store.task(id)).toEqual(before);
  expect(store.record(id, { kind: 'passed', run: 2, why: 'done', proof: [] }).step).toBe('check');
});

test('the history says what happened, how it went, why, and with what proof', () => {
  const { id } = store.create(input);
  store.record(id, { kind: 'started' });
  store.record(id, { kind: 'failed', run: 1, why: 'no answer', proof: ['log line'] });
  store.record(id, { kind: 'failed', run: 1, why: 'no answer', proof: ['log line'] });
  const history = store.history(id);
  expect(history).toHaveLength(3);
  expect(history[2]).toMatchObject({ step: 'plan', what: 'Plan failed, try 1 of 2', went: 'badly', why: 'no answer', proof: ['log line'] });
});

test('a refused step leaves no trace', () => {
  const { id } = store.create(input);
  expect(() => store.record(id, { kind: 'approved', parts: [] })).toThrow();
  expect(store.history(id)).toHaveLength(1);
  store.record(id, { kind: 'started' });
});

test('the limits hold when steps start and tasks are created', () => {
  const ids = [1, 2, 3].map(() => store.create(input).id);
  expect(() => store.create(input)).toThrow('3 open tasks');
  store.record(ids[0]!, { kind: 'started' });
  store.record(ids[1]!, { kind: 'started' });
  expect(() => store.record(ids[2]!, { kind: 'started' })).toThrow('2 agents');
});

test('values from .env files never reach the database', () => {
  const folder = join(home, 'project');
  mkdirSync(join(folder, 'app'), { recursive: true });
  mkdirSync(join(folder, 'node_modules/x'), { recursive: true });
  writeFileSync(join(folder, '.env'), 'DB_NAME=shop\nSHORT=abc-key\nLONG=abc-key-longer\nDEBUG=true\nPEM="first-line-1\nsecond-line-2"\n');
  writeFileSync(join(folder, 'app/.env.local'), 'TOKEN=nested-secret\n');
  writeFileSync(join(folder, '.env.example'), 'TOKEN=put-it-here\n');
  writeFileSync(join(folder, 'node_modules/x/.env'), 'TOKEN=not-yours\n');
  secrets = readSecrets(findEnvFiles(folder));

  const { id } = store.create({
    ...input,
    title: 'Use abc-key-longer',
    decisions: [{ id: 'd1', text: 'Keep nested-secret' }],
    parts: [{ id: 'shop', name: 'abc-key', risk: 'low', changesDatabase: false }],
  });
  store.record(id, { kind: 'started' });
  store.record(id, { kind: 'failed', run: 1, why: 'login with abc-key is true', proof: ['sent second-line-2, put-it-here, not-yours'] });

  const saved = JSON.stringify([store.task(id), store.history(id)]);
  for (const secret of ['abc-key', 'longer', 'nested-secret', 'second-line-2']) expect(saved).not.toContain(secret);
  expect(saved).toContain('login with [hidden] is true');
  expect(saved).toContain('put-it-here, not-yours');
  expect(store.task(id)).toMatchObject({ project: 'shop', parts: [{ id: 'shop' }] });
});

test('ready-made teams read back unchanged, and an edited team is kept', () => {
  addReadyMadeTeams(home);
  for (const name of Object.keys(READY_MADE)) expect(readTeam(home, name)).toEqual(READY_MADE[name]);
  writeFileSync(join(home, 'teams/build.yaml'), 'name: Mine\nsteps:\n  - { id: do, name: Do, who: main, hands_over: x }\n  - { id: you, name: You, who: you, hands_over: y }\n');
  addReadyMadeTeams(home);
  expect(readTeam(home, 'build')).toMatchObject({ name: 'Mine', adviser: true });
});

test.each([
  ['a review before yours', ['  - id: rev', '    name: Review', '    who: code-reviewer', '    hands_over: x'], 3, 'code review must come after your step'],
  ['a wrong step to go back to', ['  - id: do', '    name: Do', '    who: main', '    hands_over: x', '    if_fails: nope'], 7, '"nope" is not an earlier step'],
  ['a misspelt word', ['  - id: do', '    nmae: Do', '    who: main', '    hands_over: x'], 3, 'nmae'],
  ['a wrong value', ['  - id: do', '    name: Do', '    who: main', '    hands_over: x', '    tries: many'], 7, 'tries'],
  ['broken YAML', ['  - id: do', '    name: Do: it', '    who: main', '    hands_over: x'], 4, ''],
])('%s in a team file names the line', (_name, step, line, message) => {
  mkdirSync(join(home, 'teams'));
  const yours = ['  - id: you', '    name: You', '    who: you', '    hands_over: y'];
  writeFileSync(join(home, 'teams/bad.yaml'), ['name: Bad', 'steps:', ...step, ...yours].join('\n'));
  const read = () => readTeam(home, 'bad');
  expect(read).toThrow(FileMistake);
  expect(read).toThrow(`line ${line}:`);
  expect(read).toThrow(message);
});

test('settings and projects have safe defaults', () => {
  expect(readSettings(home)).toEqual({ agents_at_once: 2, open_tasks_per_project: 3, silent_minutes: 10 });
  expect(readProjects(home)).toEqual({});
  writeFileSync(join(home, 'projects/shop.yaml'), 'name: Shop\nfolder: C:/project-code/shop\nteam: build\n');
  expect(readProjects(home).shop).toMatchObject({ name: 'Shop', team: 'build' });
});

import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { findEnvFiles } from '../folders/env-files.ts';
import { READY_MADE } from '../core/ready-made.ts';
import type { NewTask } from '../core/task.ts';
import { addReadyMadeTeams, FileMistake, readProjects, readSettings, readTeam } from './files.ts';
import { readSecrets } from './secrets.ts';
import { LESSON_SCHEMA } from './lessons.ts';
import { openStore, type Store } from './store.ts';

const limits = { agentsAtOnce: 2, openTasksPerProject: () => 3 };
const input: NewTask = { project: 'shop', title: 'Filter', decisions: [], parts: [], loop: READY_MADE.build!, chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: 'C:/shop' } };
const links = (...after: number[]) => after.map((task) => ({ task, why: `uses ${task}` }));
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
  expect(store.create(input).state.kind).toBe('queued');
  store.record(ids[0]!, { kind: 'started' });
  store.record(ids[1]!, { kind: 'started' });
  expect(() => store.record(ids[2]!, { kind: 'started' })).toThrow('2 agents');
});

test('a task saved before tasks could wait for each other waits for none', () => {
  const { id } = store.create(input);
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  db.exec("UPDATE tasks SET body = json_remove(body, '$.after')");
  db.close();
  expect(store.task(id).after).toEqual([]);
  expect(store.recentTasks()).toMatchObject([{ task: { after: [] } }]);
  expect(store.record(id, { kind: 'started' }).state.kind).toBe('running');
});

test('a task can come after others from the start, and only after tasks that exist', () => {
  store.create(input);
  expect(() => store.create({ ...input, after: links(1, 2) })).toThrow('There is no task 2');
  expect(store.openTasks()).toHaveLength(1);

  const { id, after } = store.create({ ...input, after: links(1) });
  expect(after).toEqual([1]);
  expect(store.history(id)).toMatchObject([{ what: 'Task created: Filter' }, { what: 'Waits for task 1 from now on', why: 'uses 1' }]);
  expect(() => store.record(id, { kind: 'started' })).toThrow('Task 2 waits for task 1');
});

test('a link that makes a circle or names no task is refused and leaves no trace', () => {
  for (const after of [[], [1], [2]]) store.create({ ...input, after: links(...after) });
  const link = (id: number, ...after: number[]) => store.record(id, { kind: 'linked', after: links(...after) });
  expect(() => link(1, 3)).toThrow("Task 3 already waits for task 1 (3 after 2, 2 after 1), so task 1 can't wait for task 3");
  expect(() => link(1, 1)).toThrow("Task 1 can't wait for itself");
  expect(() => link(3, 1, 9)).toThrow('There is no task 9');
  expect(store.task(1).after).toEqual([]);
  expect(store.task(3).after).toEqual([2]);
  expect(store.history(1)).toHaveLength(1);
});

test('a link saved before links had a reason still holds the task, and can get one', () => {
  store.create(input);
  const { id } = store.create({ ...input, after: links(1) });
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  db.exec("UPDATE tasks SET body = json_remove(body, '$.afterWhy')");
  db.close();
  expect(store.task(id).after).toEqual([1]);
  expect(store.task(id)).not.toHaveProperty('afterWhy');
  expect(store.tasksInPlay()).toHaveLength(2);
  expect(() => store.record(id, { kind: 'started' })).toThrow('Task 2 waits for task 1');
  store.record(id, { kind: 'linked', after: [{ task: 1, why: 'uses its new table' }] });
  expect(store.task(id)).toMatchObject({ after: [1], afterWhy: { 1: 'uses its new table' } });
  expect(store.history(id).at(-1)).toMatchObject({ what: 'New reason to wait for task 1', why: 'uses its new table' });
});

test('what an open task waits for stays in the list, however long ago it ended', () => {
  const end = (id: number) => store.record(id, { kind: 'abandoned', why: 'x' });
  for (const after of [[], [], [1]]) store.create({ ...input, after: links(...after) });
  end(1);
  end(2);
  expect(store.recentTasks(0).map(({ task }) => task.id)).toEqual([3, 1]);
  expect(store.tasksInPlay().map(({ id }) => id)).toEqual([1, 3]);
  end(3);
  expect(store.recentTasks(0)).toEqual([]);
});

test('values from .env files never reach the database, also not in what the worker did not do or in the reason of a link', () => {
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

  store.record(id, { kind: 'started' });
  store.record(id, { kind: 'models-planned', models: { review: 'opus' }, leftOut: ['There is no step "abc-key"'], risk: 'the part "Send nested-secret" is high risk' });
  expect(store.task(id).plannedRisk).toBe('the part "Send [hidden]" is high risk');
  store.record(id, { kind: 'parts-set', parts: store.task(id).parts, leftOut: ['lgtm can\'t read "PART: x | nested-secret"'] });
  expect(store.history(id).at(-1)!.why).toBe('Left out: lgtm can\'t read "PART: x | [hidden]"');
  store.record(id, { kind: 'passed', run: 2, why: 'ok', proof: [], notDone: [{ part: 'shop', text: 'login with nested-secret' }] });
  expect(store.task(id).notDone).toEqual([{ part: 'shop', text: 'login with [hidden]' }]);
  store.record(store.create(input).id, { kind: 'linked', after: [{ task: id, why: 'uses its nested-secret' }] });
  expect(store.task(2).afterWhy).toEqual({ [id]: 'uses its [hidden]' });

  const saved = JSON.stringify([id, 2].map((one) => [store.task(one), store.history(one)]));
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
  expect(readSettings(home)).toEqual({ agents_at_once: 2, models: ['haiku', 'sonnet', 'opus'], tailscale: false, open_tasks_per_project: 3, silent_minutes: 10, team: 'build', merge: 'lgtm', pull_request: { then: 'you', how: 'merge' }, env_files: 'leave' });
  expect(readProjects(home)).toEqual({});
  writeFileSync(join(home, 'projects/shop.yaml'), 'name: Shop\nfolder: C:/project-code/shop\nteam: build\n');
  expect(readProjects(home).shop).toMatchObject({ name: 'Shop', team: 'build' });
});

test('the risky changes of a project are read, and a mistake in them names the line', () => {
  readProjects(home);
  const write = (...lines: string[]) => writeFileSync(join(home, 'projects/shop.yaml'), ['name: Shop', 'folder: C:/shop', 'team: build', 'risky:', ...lines].join('\n'));
  write('  - name: Database', '    files: [db/**]', '    lines: create table', '    database: true', '  - name: Sign-in', '    files: [src/proxy.ts]');
  expect(readProjects(home).shop!.risky).toEqual([
    { name: 'Database', files: ['db/**'], lines: 'create table', database: true },
    { name: 'Sign-in', files: ['src/proxy.ts'], database: false },
  ]);
  write('  - name: Database', '    files: [db/**]', '    lines: "create (table"');
  expect(() => readProjects(home)).toThrow('line 7: lines: is not a pattern');
  for (const wrong of ['db/', './db/**', '/db/**', String.raw`db\\a.sql`]) {
    write('  - name: Database', `    files: ['${wrong}']`);
    expect(() => readProjects(home), wrong).toThrow('write it from the top of the project');
  }
  write('  - name: Database', '    files: []');
  expect(() => readProjects(home)).toThrow('needs at least one file');
  write('  - name: Database', '    files: [a]', '  - name: Database', '    files: [b]');
  expect(() => readProjects(home)).toThrow('two of them have the same name');
});

test('a check can be for lgtm only, and a project can list its scripts', () => {
  readProjects(home);
  const write = (...lines: string[]) => writeFileSync(join(home, 'projects/shop.yaml'), ['name: Shop', 'folder: C:/shop', 'team: build', ...lines].join('\n'));
  write('checks:', '  - name: Tests', '    run: npm test');
  expect(readProjects(home).shop).toEqual({ name: 'Shop', folder: 'C:/shop', team: 'build', checks: [{ name: 'Tests', run: 'npm test', minutes: 10 }], env_files: 'leave', merge: 'lgtm', pull_request: { then: 'you', how: 'merge' }, open_tasks_per_project: 3, silent_minutes: 10 });
  write('checks:', '  - name: Browser', '    run: npm run e2e', '    once: true', 'scripts:', '  - name: seed', '    run: npm run seed', '    for: made-up data');
  expect(readProjects(home).shop).toMatchObject({ checks: [{ once: true }], scripts: [{ name: 'seed', run: 'npm run seed', for: 'made-up data' }] });
  for (const [lines, message] of [
    [['checks:', '  - name: Browser', '    run: x', '    once: sometimes'], 'once:'],
    [['checks:', '  - name: Browser', '    run: x', '    twice: true'], 'twice'],
    [['scripts:', '  - name: seed', '    run: x'], 'for: must be text'],
    [['scripts:', '  - name: seed', "    run: ' '", '    for: y'], 'run: must not be empty'],
    [['scripts:', '  - name: seed', '    run: x', '    for: y', '    when: z'], 'when'],
    [['scripts:', '  - name: seed', '    run: x', '    for: y', '  - name: seed', '    run: z', '    for: y'], 'two of them have the same name'],
  ] as const) {
    write(...lines);
    expect(() => readProjects(home), message).toThrow(message);
  }
});

test('a full database of version 4 opens, keeps every line and goes on', () => {
  const { id } = store.create({ ...input, decisions: [{ id: 'd1', text: 'in the link' }] });
  store.record(id, { kind: 'started' });
  store.record(id, { kind: 'failed', run: 1, why: 'no answer', proof: ['log line'] });
  const before = store.history(id);
  store.close();
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  db.exec("DROP TABLE cleared; DROP TABLE numbers; DROP TABLE token_spans; DROP TABLE token_messages; DROP TABLE token_files; DROP TABLE agents; DROP TABLE lessons_given; DROP TABLE looks; DROP TABLE phones; ALTER TABLE history DROP COLUMN kind; UPDATE tasks SET body = json_remove(body, '$.decisions[0].at'); ALTER TABLE history DROP COLUMN model; PRAGMA user_version = 4");
  db.close();

  store = open();
  expect(before.map(({ kind }) => kind)).toEqual(['created', 'started', 'failed']);
  expect(store.history(id)).toEqual(before.map((line) => ({ ...line, kind: null })));
  expect(store.task(id).decisions).toEqual([{ id: 'd1', text: 'in the link' }]);
  store.record(id, { kind: 'decided', text: 'several at once', under: 1 }, 5);
  expect(store.task(id).decisions).toEqual([{ id: 'd1', text: 'in the link' }, { id: 'd2', text: 'several at once', after: 'd1', at: 5 }]);
  expect(store.history(id).at(-1)).toMatchObject({ kind: 'decided', what: 'You decided, following from 1: several at once' });
  store.close();
  store = open();
  expect(store.history(id)).toHaveLength(4);
});

test('a database of version 8 opens with its lessons kept, and counts from then on', () => {
  const [{ id }, other] = [store.create(input), store.create(input)];
  store.lessons.learned([store.task(id)], { lessons: [{ kind: 'keep', text: 'Write the test first', cause: 'it found the mistake', task: id, line: null }], changes: [] }, 5);
  const before = store.lessons.all();
  store.close();
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  db.exec('DROP TABLE cleared; DROP TABLE numbers; DROP TABLE token_spans; DROP TABLE token_messages; DROP TABLE token_files; DROP TABLE agents; DROP TABLE lessons_given; ALTER TABLE history DROP COLUMN model; PRAGMA user_version = 8');
  db.close();

  store = open();
  expect(before).toHaveLength(1);
  expect(store.lessons.all()).toEqual(before);
  expect(store.lessons.uses()).toEqual(new Map());
  store.lessons.given({ task: other.id, run: 1, step: 'plan' }, before);
  store.close();
  store = open();
  expect(store.lessons.uses()).toEqual(new Map([[1, { tasks: 1, reworked: 0 }]]));
});

test('a database of version 11 opens, and keeps the agents that lgtm starts from then on', () => {
  const { id } = store.create(input);
  store.close();
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  db.exec('DROP TABLE cleared; DROP TABLE numbers; DROP TABLE token_spans; DROP TABLE token_messages; DROP TABLE token_files; DROP TABLE agents; ALTER TABLE history DROP COLUMN model; PRAGMA user_version = 11');
  db.close();

  store = open();
  expect(store.task(id).title).toBe(input.title);
  store.agents.add({ name: 'lgtm 1 Plan 0a1b2c', at: 5, id: null, chat: null });
  store.agents.add({ name: 'lgtm 1 Plan 3d4e5f', at: 6, id: null, chat: null });
  store.agents.learned('lgtm 1 Plan 3d4e5f', { id: 'a1', chat: 'c1' });
  store.close();
  store = open();
  expect(store.agents.all()).toEqual([{ name: 'lgtm 1 Plan 0a1b2c', at: 5, id: null, chat: null }, { name: 'lgtm 1 Plan 3d4e5f', at: 6, id: 'a1', chat: 'c1' }]);
  store.agents.drop('lgtm 1 Plan 0a1b2c');
  expect(store.agents.all().map(({ id }) => id)).toEqual(['a1']);
});

test('a task from before a step could have a model opens and goes on', () => {
  const { id } = store.create(input);
  store.record(id, { kind: 'started' });
  store.close();
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  db.exec('DROP TABLE cleared; DROP TABLE numbers; DROP TABLE token_spans; DROP TABLE token_messages; DROP TABLE token_files; ALTER TABLE history DROP COLUMN model; PRAGMA user_version = 12');
  db.close();

  store = open();
  store.record(id, { kind: 'passed', run: 1, why: 'covers all', proof: [] });
  expect(store.history(id).every((line) => !('model' in line))).toBe(true);
  store.record(id, { kind: 'model-chosen', step: 'review', model: 'opus' });
  expect(store.task(id)).toMatchObject({ step: 'do', yourModels: { review: 'opus' } });
});

test('the history keeps the model of a try', () => {
  const { id } = store.create(input);
  const model = { by: 'team', name: 'opus' } as const;
  store.record(id, { kind: 'started', model });
  store.record(id, { kind: 'ran', run: 1, model: 'claude-opus-5-6' });
  store.record(id, { kind: 'failed', run: 1, why: 'too vague', proof: [] });
  store.close();
  store = open();
  expect(store.history(id).map((line) => line.model)).toEqual([undefined, model, { ...model, ran: 'claude-opus-5-6' }]);
});

test('what you looked at before lgtm kept two times counts as looked at then', () => {
  const { id } = store.create(input);
  store.looks.save(id, 'd1', 'old proof', 100);
  store.close();
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  db.exec('DROP TABLE cleared; DROP TABLE numbers; DROP TABLE token_spans; DROP TABLE token_messages; DROP TABLE token_files; DROP TABLE agents; DROP TABLE lessons_given; ALTER TABLE looks DROP COLUMN again; ALTER TABLE history DROP COLUMN model; PRAGMA user_version = 7');
  db.close();

  store = open();
  expect(store.looks.of(id).get('d1')).toEqual({ proof: 'old proof', first: 100, last: 100 });
  store.looks.save(id, 'd1', 'old proof', 200);
  expect(store.looks.of(id).get('d1')).toEqual({ proof: 'old proof', first: 100, last: 200 });
  store.looks.save(id, 'd1', 'new proof', 300);
  expect(store.looks.of(id).get('d1')).toEqual({ proof: 'new proof', first: 300, last: 300 });
});

test('each project takes as many open tasks as its own limit says', () => {
  const own = openStore(join(home, 'limits.db'), { limits: { agentsAtOnce: 2, openTasksPerProject: (project) => (project === 'shop' ? 1 : 2) }, secretsOf: () => [] });
  const start = (project: string, title: string) => own.create({ ...input, project, title });
  const kinds = [start('shop', 'one'), start('shop', 'two'), start('games', 'one'), start('games', 'two'), start('games', 'three')].map(({ state }) => state.kind);
  expect(kinds).toEqual(['ready', 'queued', 'ready', 'ready', 'queued']);
  own.close();
});

/** Three open tasks, and behind them as many in the queue as there are lists of links. */
const fill = (...after: number[][]) => {
  for (let i = 0; i < 3; i++) store.create(input);
  return after.map((ids) => store.create({ ...input, after: links(...ids), place: COPY, projectFolder: 'C:/shop' }).id);
};
const COPY = { kind: 'copy', folder: 'C:/shop.worktrees/task-4', branch: 'lgtm/task-4', address: 'task-4.localhost', firstPort: 4600 } as const;
const end = (id: number) => store.record(id, { kind: 'abandoned', why: 'not needed' });
const queueNow = () => store.openTasks().flatMap(({ id, state }) => (state.kind === 'queued' ? [[state.turn, id]] : [])).sort(([a], [b]) => a! - b!).map(([, id]) => id);

test('a full project puts a new task in the queue, with all it was given and no folder yet', () => {
  const [id] = fill([1]);
  expect(store.task(id!)).toMatchObject({ title: 'Filter', after: [1], state: { kind: 'queued', turn: 1 }, place: { kind: 'none', folder: 'C:/shop' }, placeReady: false });
  expect(store.history(id!).map(({ what, why }) => [what, why])).toEqual([
    ['Task created in the queue: Filter', 'shop already has 3 open tasks: 1, 2, 3'],
    ['Waits for task 1 from now on', 'uses 1'],
  ]);
});

test('a new task never overtakes one that could leave the queue right now', () => {
  const [first] = fill([]);
  end(1);
  const late = store.create(input);
  expect(late.state).toMatchObject({ kind: 'queued', turn: 2 });
  expect(store.history(late.id)[0]!.why).toBe(`Task ${first} came before it and goes first`);
  // One that waits for another task leaves the room to the new one.
  store.record(first!, { kind: 'linked', after: links(2) });
  store.record(late.id, { kind: 'linked', after: links(2) });
  expect(store.create(input).state.kind).toBe('ready');
});

test('a new task that waits for the queue goes behind it, so a project with room does not fill up unseen', () => {
  const [head] = fill([2]);
  end(1);
  const direct = store.create({ ...input, after: links(head!) });
  const behindIt = store.create({ ...input, after: links(direct.id) });
  expect([direct, behindIt].map(({ state }) => state.kind)).toEqual(['queued', 'queued']);
  expect(store.history(direct.id)[0]!.why).toBe(`It waits for task ${head}, which can not go on before the queue does`);
  expect(queueNow()).toEqual([head, direct.id, behindIt.id]);
  // It leaves the room to a task that can start right away.
  expect(store.create(input).state.kind).toBe('ready');
});

test('one free place lets in one task, also when two rounds chose their folders at the same time', () => {
  const [first, second] = fill([], []);
  expect(store.letIn(first!, COPY)).toBeNull();
  end(1);
  expect(store.letIn(second!, COPY)).toBeNull();
  expect(store.letIn(first!, COPY)).toMatchObject({ state: { kind: 'ready' }, place: COPY, placeReady: false });
  expect(store.letIn(first!, COPY)).toBeNull();
  expect(store.letIn(second!, COPY)).toBeNull();
  expect(store.history(first!).at(-1)).toMatchObject({ kind: 'let-in', what: 'The task left the queue, because there was room' });
  // Another start of lgtm sees the same.
  store.close();
  store = open();
  expect(queueNow()).toEqual([second]);
  expect(store.task(first!).place).toEqual(COPY);
});

test('a long queue does not push ended work out of the list', () => {
  const [first] = fill([], [], []);
  end(1);
  expect(store.recentTasks(3).map(({ task }) => task.id)).toEqual([6, 5, first, 3, 2, 1]);
});

test('you put the queue in another order, and what changed meanwhile keeps its sense', () => {
  const [a, b, c, d] = fill([], [], [], []);
  const changed = () => store.recentTasks().map(({ task, changedAt }) => [task.id, changedAt]);
  const before = changed();
  store.sortQueue('shop', [d!, a!], Date.now() + 1000);
  expect(queueNow()).toEqual([d, a, b, c]);
  expect(changed()).toEqual(before);
  end(a!);
  end(1);
  store.letIn(d!, COPY);
  store.sortQueue('shop', [c!, a!, d!, 1, 99, c!]);
  expect(queueNow()).toEqual([c, b]);
  expect(store.task(d!).state.kind).toBe('ready');
  expect(store.history(c!)).toHaveLength(1);
  store.sortQueue('blog', [b!, c!]);
  expect(queueNow()).toEqual([c, b]);
});

test('a project follows General for each choice about a pull request that it does not make itself', () => {
  mkdirSync(join(home, 'projects'), { recursive: true });
  const write = (text: string) => writeFileSync(join(home, 'projects', 'shop.yaml'), `name: Shop\nfolder: C:/shop\nmerge: pull-request\n${text}`);
  writeFileSync(join(home, 'settings.yaml'), 'pull_request:\n  then: checks\n  how: squash\n');
  write('');
  expect(readProjects(home).shop).toMatchObject({ merge: 'pull-request', pull_request: { then: 'checks', how: 'squash' } });
  write('pull_request:\n  then: open\n');
  expect(readProjects(home).shop!.pull_request).toEqual({ then: 'open', how: 'squash' });
  write('pull_request:\n  then: later\n');
  expect(() => readProjects(home)).toThrow(/shop\.yaml, line 5/);
});

test('an older lgtm does not open the tasks any more, because it would not know a task in the queue, an agent that asks you or a loop', () => {
  store.close();
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  const { user_version } = db.prepare('PRAGMA user_version').get() as { user_version: number };
  expect(user_version).toBe(22);
  db.exec('DROP TABLE cleared; DROP TABLE numbers; DROP TABLE token_spans; DROP TABLE token_messages; DROP TABLE token_files; DROP TABLE agents; DROP TABLE lessons_given; ALTER TABLE history DROP COLUMN model; PRAGMA user_version = 8');
  db.close();
  store = open();
  store.close();
  const after = new DatabaseSync(join(home, 'lgtm.db'));
  expect(after.prepare('PRAGMA user_version').get()).toEqual({ user_version: 22 });
  after.close();
  store = open();
});

/** What no command does: it takes the newest rows out of the file itself. */
function without(sql: string): void {
  store.close();
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  db.exec(sql);
  db.close();
  store = open();
}

test('the number of a task or a lesson is never given out twice, also when the newest one is gone', () => {
  store.create(input);
  const { id } = store.create(input);
  const learn = () => store.lessons.learned([store.task(1)], { lessons: [{ kind: 'keep', text: 'Write the test first', cause: null, task: 1, line: null }], changes: [] });
  learn();
  learn();
  without(`PRAGMA foreign_keys = OFF; DELETE FROM history WHERE task_id = ${id}; DELETE FROM tasks WHERE id = ${id}; DELETE FROM lessons WHERE id = 2`);
  expect(store.nextId()).toBe(3);
  expect(store.create(input).id).toBe(3);
  learn();
  expect(store.lessons.all().map((one) => one.id)).toEqual([3, 1]);
});

test('a database from before numbers were kept goes on after its largest ones', () => {
  store.create(input);
  store.create(input);
  store.lessons.learned([store.task(1)], { lessons: [{ kind: 'keep', text: 'Write the test first', cause: null, task: 1, line: null }], changes: [] });
  without('DROP TABLE cleared; DROP TABLE numbers; PRAGMA user_version = 19');
  expect(store.create(input).id).toBe(3);
  store.lessons.learned([store.task(1)], { lessons: [{ kind: 'keep', text: 'Read the log', cause: null, task: 1, line: null }], changes: [] });
  expect(store.lessons.all().map((one) => one.id)).toEqual([2, 1]);
});

test('an attempt of a contest and a queued task use up their numbers too', () => {
  const place = { kind: 'none', folder: 'C:/shop' } as const;
  expect(store.create({ ...input, attempts: [{ way: '', place }, { way: '', place }] }).id).toBe(1);
  store.tasksUpTo(7);
  store.tasksUpTo(2);
  expect(store.create(input).id).toBe(8);
});

test('a database of the version before keeps every lesson, its number and what it was given to', () => {
  const [{ id }, other] = [store.create(input), store.create(input)];
  store.record(id, { kind: 'started' });
  store.record(id, { kind: 'failed', run: 1, why: 'no answer', proof: ['log line'] });
  const line = store.lessons.withLines(store.task(id)).lines.at(-1)!.id;
  const lesson = (kind: 'keep' | 'avoid', text: string, cause: string | null, at: number | null) => ({ kind, text, cause, task: id, line: at });
  store.lessons.learned([store.task(id)], { lessons: [lesson('keep', 'One', null, null), lesson('avoid', 'Two', 'because', line), lesson('keep', 'Three', null, line)], changes: [] }, 5);
  store.lessons.told([{ lesson: 2, state: 'in use' }]);
  store.lessons.choose(2, 'rejected');
  store.lessons.given({ task: other.id, run: 1, step: 'plan' }, store.lessons.all(), 6);
  const [lessons, uses, untold] = [store.lessons.all(), store.lessons.uses(), store.lessons.untold()];

  // The table as it was, with its ties to the tasks and the history.
  const columns = 'id, project, kind, text, cause, task_id, line_id, at, state, told';
  without(`PRAGMA foreign_keys = OFF; DELETE FROM lessons WHERE id = 1; UPDATE numbers SET last = 7 WHERE kind = 'lesson'; ALTER TABLE lessons RENAME TO newer;
    ${LESSON_SCHEMA.split(';')[0]}; INSERT INTO lessons (${columns}) SELECT ${columns} FROM newer; DROP TABLE newer;
    DROP TABLE lessons_given; CREATE TABLE lessons_given (task_id INTEGER NOT NULL REFERENCES tasks (id), run INTEGER NOT NULL, lesson_id INTEGER NOT NULL REFERENCES lessons (id), step TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (task_id, run, lesson_id)) STRICT, WITHOUT ROWID;
    INSERT INTO lessons_given VALUES (2, 1, 2, 'plan', 6), (2, 1, 3, 'plan', 6);
    DROP TABLE cleared; PRAGMA user_version = 20`);

  expect(store.lessons.all()).toEqual(lessons.filter((one) => one.id !== 1));
  expect(store.lessons.uses()).toEqual(new Map([...uses].filter(([one]) => one !== 1)));
  expect(store.lessons.untold()).toEqual(untold.filter((one) => one.id !== 1));
  store.lessons.learned([store.task(id)], { lessons: [lesson('keep', 'Four', null, null)], changes: [] });
  expect(store.lessons.all()[0]!.id).toBe(8);
  // The table of what was given still belongs to the lessons, and the lessons no longer to a task.
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  const tiesOf = (table: string) => db.prepare('SELECT "table" FROM pragma_foreign_key_list(?) ORDER BY 1').all(table).map((row) => row.table);
  expect([tiesOf('lessons'), tiesOf('lessons_given'), db.prepare('PRAGMA foreign_key_check').all()]).toEqual([[], ['lessons', 'tasks'], []]);
  db.close();
  expect(() => store.lessons.given({ task: 2, run: 9, step: 'plan' }, [{ ...lessons[0]!, id: 99 }])).toThrow('FOREIGN KEY');
});

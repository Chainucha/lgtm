import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { FIRST_MODELS } from '../core/models.ts';
import { READY_MADE } from '../core/ready-made.ts';
import { apply, createTask, type Task } from '../core/task.ts';
import { tipOf } from '../folders/merge.ts';
import { changesBetween, changesSince, commitOf } from '../folders/snapshot.ts';
import { createFoundIn } from './found.ts';
import { createModels } from './models.ts';

let folder: string;
let task: Task;
const git = (...args: string[]) => execFileSync('git', ['-C', folder, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'pipe' });
const write = (file: string) => {
  mkdirSync(join(folder, file, '..'), { recursive: true });
  writeFileSync(join(folder, file), 'create table a (id int);\n');
};
const commit = (file: string) => {
  write(file);
  git('add', '.');
  git('commit', '-qm', file);
};
/** The model of the code review, where the planner chose haiku and the project calls every change in db/ risky. */
async function reviewer() {
  const risky = [{ name: 'Database', files: ['db/**'], database: true }];
  const models = createModels({ task: () => task, list: () => FIRST_MODELS, inFile: () => null, newestCommit: () => tipOf(folder, 'task'), foundIn: createFoundIn({ projectOf: () => ({ risky }), changesSince, changesBetween }) });
  return (await models.all(task)).find(({ step }) => step === 'review')!.auto;
}

beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), 'lgtm-models-'));
  git('init', '-q', '-b', 'main');
  commit('a.ts');
  const made = createTask(1, { project: 'shop', title: 'Filter', decisions: [], parts: [], loop: READY_MADE.build!, chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder } }, 0);
  task = { ...apply(made, { kind: 'models-planned', models: { review: 'haiku' }, leftOut: [] }, 0), placeReady: true, base: await commitOf(folder) };
  git('switch', '-qc', 'task');
  commit('b.ts');
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const REFUSED = { by: 'default', refused: expect.stringContaining('lgtm found "Database" in the code') };

test('a risky change counts for the model from the moment it stands in the folder', async () => {
  expect(await reviewer()).toEqual({ by: 'planner', name: 'haiku' });
  write('db/1.sql');
  expect(await reviewer()).toEqual(REFUSED);
  git('add', '.');
  git('commit', '-qm', 'table');
  expect(await reviewer()).toEqual(REFUSED);
});

test('a risky change on the branch counts also while the folder shows something else', async () => {
  commit('db/1.sql');
  git('switch', '-q', 'main');
  expect(await reviewer()).toEqual(REFUSED);
});

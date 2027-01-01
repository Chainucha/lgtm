import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { findCopy, makeCopy, mergeStateOf, removeCopy } from './copy.ts';
import { startOf } from './merge.ts';
import type { Place } from '../core/place.ts';
import { choosePlace, portIsFree } from './place.ts';

type Copy = Extract<Place, { kind: 'copy' }>;
const allFree = async () => true;
const normal = { place: { kind: 'normal', folder: 'C:/shop' } as Place };
const ask = (id: number, project = 'shop') => ({ id, projectFolder: `C:/${project}` });

test('every task gets a copy, also the first one of a project, and no two tasks share a folder, address or port', async () => {
  const taken: { place: Place }[] = [];
  for (const [id, project] of [[1, 'shop'], [2, 'shop'], [3, 'blog'], [4, 'blog'], [5, 'shop']] as const) {
    taken.push({ place: await choosePlace(ask(id, project), taken, allFree) });
  }
  const copies = taken.flatMap(({ place }) => (place.kind === 'copy' ? [place] : []));
  expect(copies.map((copy) => copy.firstPort)).toEqual([4600, 4610, 4620, 4630, 4640]);
  expect(new Set(copies.map((copy) => copy.address)).size).toBe(5);
  expect(new Set(copies.map((copy) => copy.folder)).size).toBe(5);
});

test('ports of a finished task are used again, and ports of other programs are skipped', async () => {
  const third: Place = { kind: 'copy', folder: 'x', branch: 'x', address: 'x', firstPort: 4610 };
  expect(await choosePlace(ask(9), [normal, { place: third }], allFree)).toMatchObject({ firstPort: 4600 });
  expect(await choosePlace(ask(9), [normal], async (port) => port !== 4605)).toMatchObject({ firstPort: 4610 });
});

test.each(['127.0.0.1', '::1'])('a port in use on %s is not free', async (host) => {
  const server = createServer();
  const port = await new Promise<number>((resolve) => server.listen(0, host, () => resolve((server.address() as { port: number }).port)));
  expect(await portIsFree(port)).toBe(false);
  await new Promise((resolve) => server.close(resolve));
  expect(await portIsFree(port)).toBe(true);
});

const git = (folder: string, ...args: string[]) => execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8' }).trim();
const save = (folder: string, message: string) => {
  git(folder, 'add', '.');
  git(folder, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', message);
};

function newProject(): { project: string; copy: Copy } {
  const project = join(mkdtempSync(join(tmpdir(), 'lgtm-folders-')), 'shop');
  mkdirSync(join(project, 'api'), { recursive: true });
  git(project, 'init', '-qb', 'main');
  writeFileSync(join(project, '.gitignore'), '.env*\n');
  writeFileSync(join(project, 'page.txt'), 'main');
  save(project, 'first');
  writeFileSync(join(project, '.env'), 'KEY=root');
  writeFileSync(join(project, 'api/.env.local'), 'KEY=api');
  const copy: Copy = { kind: 'copy', folder: `${project}.worktrees/task-2`, branch: 'lgtm/task-2', address: 'task-2.localhost', firstPort: 4600 };
  return { project, copy };
}

describe.concurrent('copies', () => {
test('a copy gets no .env files unless the project file says so', async () => {
  const { project, copy } = newProject();
  await makeCopy(project, copy, 'leave', () => startOf(project, 'main', null));
  expect(existsSync(join(copy.folder, '.env'))).toBe(false);
  expect(existsSync(join(copy.folder, 'api/.env.local'))).toBe(false);
});

test('a copy starts from main, not from the branch of the first task, and has the .env files', async () => {
  const { project, copy } = newProject();
  git(project, 'switch', '-qc', 'first-task');
  writeFileSync(join(project, 'page.txt'), 'unreviewed');
  save(project, 'work of the first task');
  await makeCopy(project, copy, 'copy', () => startOf(project, 'main', null));
  expect(readFileSync(join(copy.folder, 'page.txt'), 'utf8')).toBe('main');
  expect(git(copy.folder, 'branch', '--show-current')).toBe('lgtm/task-2');
  expect(readFileSync(join(copy.folder, '.env'), 'utf8')).toBe('KEY=root');
  expect(readFileSync(join(copy.folder, 'api/.env.local'), 'utf8')).toBe('KEY=api');
});

test('making a copy twice keeps the work in it', async () => {
  const { project, copy } = newProject();
  await makeCopy(project, copy, 'copy', () => startOf(project, 'main', null));
  writeFileSync(join(copy.folder, 'page.txt'), 'my work');
  writeFileSync(join(copy.folder, '.env'), 'KEY=mine');
  await makeCopy(project, copy, 'copy', () => startOf(project, 'main', null));
  expect(readFileSync(join(copy.folder, 'page.txt'), 'utf8')).toBe('my work');
  expect(readFileSync(join(copy.folder, '.env'), 'utf8')).toBe('KEY=mine');
});

test.each([
  ['a changed file', 'page.txt', () => {}],
  ['a new file', 'new file.txt', () => {}],
  ['a changed .env file', '.env', () => {}],
  ['a staged file', 'staged.txt', (copy: Copy) => git(copy.folder, 'add', 'staged.txt')],
])('a copy with %s is never deleted', async (_name, file, then) => {
  const { project, copy } = newProject();
  await makeCopy(project, copy, 'copy', () => startOf(project, 'main', null));
  writeFileSync(join(copy.folder, file), 'KEY=work');
  then(copy);
  await expect(removeCopy(project, copy)).rejects.toThrow(file);
  expect(await findCopy(project, copy)).toEqual({ folder: copy.folder, unsaved: [file] });
  expect(readFileSync(join(copy.folder, file), 'utf8')).toBe('KEY=work');
});

test('knows when a branch is merged, also when it was squashed and main went on', async () => {
  const { project } = newProject();
  const branch = 'lgtm/task-1';
  const state = async () => (await mergeStateOf(project, branch, 'main')).state;
  expect(await state()).toBe('no-branch');
  git(project, 'switch', '-qc', branch);
  writeFileSync(join(project, 'one.txt'), '1');
  save(project, 'one');
  writeFileSync(join(project, 'two.txt'), '2');
  save(project, 'two');
  expect(await state()).toBe('waiting');
  git(project, 'switch', '-q', 'main');
  git(project, 'merge', '-q', '--squash', branch);
  save(project, 'squashed');
  writeFileSync(join(project, 'three.txt'), '3');
  save(project, 'more on main');
  expect(await mergeStateOf(project, branch, 'main')).toEqual({ state: 'merged', into: 'main' });
});

test('a branch that conflicts with main is not merged', async () => {
  const { project } = newProject();
  git(project, 'switch', '-qc', 'lgtm/task-1');
  writeFileSync(join(project, 'page.txt'), 'task');
  save(project, 'task');
  git(project, 'switch', '-q', 'main');
  writeFileSync(join(project, 'page.txt'), 'other');
  save(project, 'other');
  expect(await mergeStateOf(project, 'lgtm/task-1', 'main')).toEqual({ state: 'waiting', into: 'main' });
});

test('a clean copy is deleted, its commits stay on the branch', async () => {
  const { project, copy } = newProject();
  await makeCopy(project, copy, 'copy', () => startOf(project, 'main', null));
  writeFileSync(join(copy.folder, 'page.txt'), 'finished');
  save(copy.folder, 'finished');
  expect(await findCopy(project, copy)).toEqual({ folder: copy.folder, unsaved: [] });
  await removeCopy(project, copy);
  expect(await findCopy(project, copy)).toBeNull();
  expect(existsSync(copy.folder)).toBe(false);
  expect(git(project, 'show', 'lgtm/task-2:page.txt')).toBe('finished');
  await removeCopy(project, copy);
});
});

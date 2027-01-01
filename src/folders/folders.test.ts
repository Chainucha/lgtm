import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmdirSync, statSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { findCopy, installPackages, makeCopy, mergeStateOf, removeCopy } from './copy.ts';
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

/** A copy whose project ignores `linked` and `packages`, and a folder outside it with work of somebody else. */
async function copyAndOutside(): Promise<{ project: string; copy: Copy; outside: string; isWhole: () => void }> {
  const { project, copy } = newProject();
  writeFileSync(join(project, '.git/info/exclude'), 'linked\npackages\n');
  await makeCopy(project, copy, 'leave', () => startOf(project, 'main', null));
  const outside = join(dirname(project), 'outside');
  mkdirSync(join(outside, 'deep'), { recursive: true });
  for (const name of ['mine.txt', 'deep/mine.txt']) writeFileSync(join(outside, name), 'mine');
  return { project, copy, outside, isWhole: () => expect(['mine.txt', 'deep/mine.txt'].map((name) => readFileSync(join(outside, name), 'utf8'))).toEqual(['mine', 'mine']) };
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
  expect(await findCopy(project, copy)).toEqual({ folder: copy.folder, risk: null, unsaved: [file], own: [] });
  expect(readFileSync(join(copy.folder, file), 'utf8')).toBe('KEY=work');
});

test('files that Git ignores and only the copy has keep it, unless the user agreed to exactly these', async () => {
  const { project, copy } = newProject();
  await makeCopy(project, copy, 'copy', () => startOf(project, 'main', null));
  writeFileSync(join(project, '.git/info/exclude'), 'data\nnode_modules\ndist\n*.log\n*.tsbuildinfo\n*.local\n*.txt.bak\n');
  const put = (where: string, name: string, text: string) => {
    mkdirSync(dirname(join(where, name)), { recursive: true });
    writeFileSync(join(where, name), text);
  };
  for (const name of ['node_modules/tool/index.js', 'api/dist/page.js', 'dev.log', 'api/a.tsbuildinfo']) put(copy.folder, name, 'made again');
  for (const where of [project, copy.folder]) put(where, 'settings.local', 'the same');
  put(project, 'page.txt.bak', 'older');
  expect(await findCopy(project, copy)).toMatchObject({ unsaved: [], own: [] });

  put(copy.folder, 'page.txt.bak', 'newer');
  put(copy.folder, 'data/été.sqlite', 'rows');
  const own = [{ name: 'data/été.sqlite', bytes: 4 }, { name: 'page.txt.bak', bytes: 5 }];
  const seen = (await findCopy(project, copy))!;
  expect(seen).toMatchObject({ unsaved: [], own });
  await expect(removeCopy(project, copy)).rejects.toThrow('was kept, because only this copy has data/été.sqlite, page.txt.bak. Git ignores them, so they are in no commit. Only the user can delete them, with "Remove this task" on the page of the task');
  await expect(removeCopy(project, copy, [seen.own[0]!, { ...seen.own[1]!, bytes: 6 }])).rejects.toThrow('only this copy has page.txt.bak. Git ignores it, so it is in no commit');
  expect(readFileSync(join(copy.folder, 'data/été.sqlite'), 'utf8')).toBe('rows');
  const { mtime } = statSync(join(copy.folder, 'data/été.sqlite'));
  utimesSync(join(copy.folder, 'data/été.sqlite'), mtime, new Date(mtime.getTime() + 5000));
  await expect(removeCopy(project, copy, seen.own)).rejects.toThrow('only this copy has data/été.sqlite. Git ignores it');
  await removeCopy(project, copy, (await findCopy(project, copy))!.own);
  expect([existsSync(copy.folder), readFileSync(join(project, 'page.txt.bak'), 'utf8')]).toEqual([false, 'older']);
});

test('a folder with many files that Git ignores is one line, and the packages of Python are made again', async () => {
  const { project, copy } = newProject();
  await makeCopy(project, copy, 'copy', () => startOf(project, 'main', null));
  writeFileSync(join(project, '.git/info/exclude'), 'rows\n.venv\n*.tmp\n');
  const put = (name: string) => {
    mkdirSync(dirname(join(copy.folder, name)), { recursive: true });
    writeFileSync(join(copy.folder, name), 'rows');
  };
  put('.venv/lib/tool.py');
  for (let i = 0; i < 25; i++) put(`rows/of/${i}.bin`);
  for (let i = 0; i < 21; i++) put(`api/${i}.tmp`);
  put('one.tmp');
  writeFileSync(join(copy.folder, 'rows/of/shop.sqlite'), 'many rows');
  for (const repository of ['rows/tool', '.venv/src/tool']) put(`${repository}/.git/HEAD`);
  const found = (await findCopy(project, copy))!;
  const own = found.own.toSorted((a, b) => a.name.localeCompare(b.name));
  expect(found.unsaved).toEqual([]);
  expect(own).toMatchObject([{ name: '.venv/src/tool/.git/', files: 1 }, { name: 'api/', bytes: 84, files: 21 }, { name: 'one.tmp', bytes: 4 }, { name: 'rows/', bytes: 109, files: 26, largest: ['of/shop.sqlite', expect.any(String), expect.any(String)] }, { name: 'rows/tool/.git/', files: 1 }]);
  put('rows/new.bin');
  await expect(removeCopy(project, copy, own)).rejects.toThrow('only this copy has rows/. Git ignores it');
  unlinkSync(join(copy.folder, 'rows/new.bin'));
  renameSync(join(copy.folder, 'rows/of/1.bin'), join(copy.folder, 'rows/of/notes.md'));
  await expect(removeCopy(project, copy, own)).rejects.toThrow('only this copy has rows/. Git ignores it');
  renameSync(join(copy.folder, 'rows/of/notes.md'), join(copy.folder, 'rows/of/1.bin'));
  await removeCopy(project, copy, own);
  expect(existsSync(copy.folder)).toBe(false);
});

test('a copy that Git would keep loses no link', async () => {
  const { project, copy, outside, isWhole } = await copyAndOutside();
  symlinkSync(outside, join(copy.folder, 'linked'), 'junction');
  git(project, 'worktree', 'lock', copy.folder);
  await expect(removeCopy(project, copy)).rejects.toThrow('It is locked. Unlock it with "git worktree unlock');
  expect(lstatSync(join(copy.folder, 'linked')).isSymbolicLink()).toBe(true);
  git(project, 'worktree', 'unlock', copy.folder);
  await removeCopy(project, copy);
  expect(existsSync(copy.folder)).toBe(false);
  isWhole();
});

test('an install never empties what a link in a commit leads to outside the copy', async () => {
  const { project, copy } = newProject();
  git(project, 'config', 'core.symlinks', 'true');
  const outside = join(dirname(project), 'shared');
  mkdirSync(outside);
  writeFileSync(join(outside, 'mine.txt'), 'mine');
  writeFileSync(join(project, 'package.json'), JSON.stringify({ name: 'made-up', version: '1.0.0', workspaces: ['packages/*'] }));
  mkdirSync(join(project, 'packages/a'), { recursive: true });
  writeFileSync(join(project, 'packages/a/package.json'), JSON.stringify({ name: 'a', version: '1.0.0' }));
  execFileSync('npm', ['install', '--package-lock-only', '--offline', '--no-audit', '--no-fund'], { cwd: project, shell: true, stdio: 'ignore' });
  symlinkSync(outside, join(project, 'packages/a/node_modules'), 'dir');
  save(project, 'a workspace with a link');
  await makeCopy(project, copy, 'leave', () => startOf(project, 'main', null));
  expect(readFileSync(join(outside, 'mine.txt'), 'utf8')).toBe('mine');
});

test('links come back when Git keeps the copy after all', async () => {
  const { project, copy, outside, isWhole } = await copyAndOutside();
  mkdirSync(join(copy.folder, 'inner'));
  git(copy.folder, 'init', '-q', 'inner');
  writeFileSync(join(copy.folder, 'inner/a.txt'), 'a');
  save(join(copy.folder, 'inner'), 'inner');
  save(copy.folder, 'a repository in the copy');
  symlinkSync(outside, join(copy.folder, 'linked'), 'junction');
  await expect(removeCopy(project, copy, (await findCopy(project, copy))!.own)).rejects.toThrow('submodules');
  expect(readFileSync(join(copy.folder, 'linked/mine.txt'), 'utf8')).toBe('mine');
  isWhole();
  unlinkSync(join(copy.folder, 'linked'));
});

test.runIf(process.platform === 'win32')('a copy that Git deletes only in part is never called gone, and no link comes back into what is left', async () => {
  const { project, copy, outside, isWhole } = await copyAndOutside();
  mkdirSync(join(copy.folder, 'packages/busy'), { recursive: true });
  symlinkSync(outside, join(copy.folder, 'linked'), 'junction');
  // Windows keeps a folder that a program works in.
  const program = spawn(process.execPath, ['-e', 'console.log(1); setInterval(() => {}, 1000)'], { cwd: join(copy.folder, 'packages/busy'), stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
  await once(program.stdout, 'data');
  try {
    await expect(removeCopy(project, copy)).rejects.toThrow(`Git deleted only a part of ${copy.folder}`);
    expect(existsSync(join(copy.folder, 'linked'))).toBe(false);
    await expect(removeCopy(project, copy)).rejects.toThrow('Close the programs that use it, and delete that folder yourself');
  } finally {
    program.kill();
    await once(program, 'exit');
  }
  isWhole();
});

test('a copy with a submodule keeps its links, because Git keeps such a copy', async () => {
  const { project, copy, outside } = await copyAndOutside();
  const other = newProject().project;
  git(copy.folder, '-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', other.replaceAll('\\', '/'), 'sub');
  save(copy.folder, 'a submodule');
  symlinkSync(outside, join(copy.folder, 'linked'), 'junction');
  await expect(removeCopy(project, copy)).rejects.toThrow('has submodules, and Git deletes no copy with submodules');
  expect(lstatSync(join(copy.folder, 'linked')).isSymbolicLink()).toBe(true);
  unlinkSync(join(copy.folder, 'linked'));
});

test('an install keeps a link named node_modules that is in a commit', async () => {
  const { project, copy } = newProject();
  git(project, 'config', 'core.symlinks', 'true');
  const pack = { name: 'made-up', version: '1.0.0' };
  writeFileSync(join(project, 'package.json'), JSON.stringify(pack));
  writeFileSync(join(project, 'package-lock.json'), JSON.stringify({ ...pack, lockfileVersion: 3, packages: { '': pack } }));
  mkdirSync(join(project, 'fixture/real'), { recursive: true });
  writeFileSync(join(project, 'fixture/real/a.txt'), 'a');
  symlinkSync('real', join(project, 'fixture/node_modules'), 'dir');
  save(project, 'a fixture with a link');
  await makeCopy(project, copy, 'leave', () => startOf(project, 'main', null));
  expect(git(copy.folder, 'status', '--porcelain')).toBe('');
  expect(lstatSync(join(copy.folder, 'fixture/node_modules')).isSymbolicLink()).toBe(true);
});

test('a file that the project folder has only through a link into the copy is not in two places', async () => {
  const { project, copy } = await copyAndOutside();
  mkdirSync(join(copy.folder, 'packages'));
  writeFileSync(join(copy.folder, 'packages/shop.sqlite'), 'rows');
  symlinkSync(join(copy.folder, 'packages'), join(project, 'packages'), 'junction');
  expect(await findCopy(project, copy)).toMatchObject({ own: [{ name: 'packages/shop.sqlite', bytes: 4 }] });
  unlinkSync(join(project, 'packages'));
});

test('a new link that Git does not ignore keeps the copy, and lgtm names the link and not what is behind it', async () => {
  const { project, copy, outside, isWhole } = await copyAndOutside();
  symlinkSync(outside, join(copy.folder, 'new'), 'junction');
  expect((await findCopy(project, copy))!.unsaved).toEqual(['new (a link)']);
  await expect(removeCopy(project, copy)).rejects.toThrow('has unsaved work and was kept: new (a link)');
  isWhole();
  unlinkSync(join(copy.folder, 'new'));
});

test('a copy with commits that are on no branch stays until they have one', async () => {
  const { project, copy } = newProject();
  await makeCopy(project, copy, 'leave', () => startOf(project, 'main', null));
  git(copy.folder, 'switch', '-q', '--detach');
  expect((await findCopy(project, copy))!.risk).toBeNull();
  writeFileSync(join(copy.folder, 'page.txt'), 'on no branch');
  save(copy.folder, 'on no branch');
  const why = `${copy.folder} has commits that are on no branch`;
  expect(await findCopy(project, copy)).toMatchObject({ risk: expect.stringContaining(why), unsaved: [] });
  await expect(removeCopy(project, copy)).rejects.toThrow(why);
  git(copy.folder, 'branch', 'mine');
  await removeCopy(project, copy);
  expect(git(project, 'show', 'mine:page.txt')).toBe('on no branch');
});

test.each([
  ['rebase', ['rebase', '-q', '--exec', 'exit 1', 'HEAD~1']],
  ['merge', ['merge', '-q', '--no-commit', '-s', 'ours', 'other']],
  ['cherry-pick', ['cherry-pick', 'other']],
])('a copy in the middle of a %s stays, also when no file in it differs', async (what, start) => {
  const { project, copy } = newProject();
  for (const [name, value] of [['user.name', 't'], ['user.email', 't@example.com']] as const) git(project, 'config', name, value);
  git(project, 'switch', '-qc', 'other');
  writeFileSync(join(project, 'page.txt'), 'other');
  save(project, 'other');
  git(project, 'switch', '-q', 'main');
  await makeCopy(project, copy, 'leave', () => startOf(project, 'main', null));
  writeFileSync(join(copy.folder, 'page.txt'), 'work');
  save(copy.folder, 'work');
  try {
    git(copy.folder, ...start);
  } catch {
    // It stops in the middle, and that is the point.
  }
  if (what === 'cherry-pick') {
    git(copy.folder, 'checkout', '-q', '--ours', 'page.txt');
    git(copy.folder, 'add', '.');
  }
  expect(git(copy.folder, 'status', '--porcelain')).toBe('');
  await expect(removeCopy(project, copy)).rejects.toThrow(`in the middle of a ${what}. Finish it there, or take it back with "git ${what} --abort"`);
  expect(existsSync(copy.folder)).toBe(true);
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
  expect(await findCopy(project, copy)).toEqual({ folder: copy.folder, risk: null, unsaved: [], own: [] });
  await removeCopy(project, copy);
  expect(await findCopy(project, copy)).toBeNull();
  expect(existsSync(copy.folder)).toBe(false);
  expect(git(project, 'show', 'lgtm/task-2:page.txt')).toBe('finished');
  await removeCopy(project, copy);
});

test.each([
  ['at the top', 'linked'],
  ['deep inside', 'api/deep/linked'],
  ['in a folder that Git ignores', 'packages/one/shop-tools'],
])('a link %s goes with the copy, and nothing behind it', async (_name, where) => {
  const { project, copy, outside, isWhole } = await copyAndOutside();
  mkdirSync(dirname(join(copy.folder, where)), { recursive: true });
  symlinkSync(outside, join(copy.folder, where), 'junction');
  await removeCopy(project, copy);
  expect(existsSync(copy.folder)).toBe(false);
  isWhole();
});

test('a link to the folder around the copy, and one whose folder is gone, go without harm', async () => {
  const { project, copy, outside, isWhole } = await copyAndOutside();
  const neighbour = join(dirname(copy.folder), 'task-3');
  mkdirSync(neighbour);
  writeFileSync(join(neighbour, 'mine.txt'), 'mine');
  const gone = join(dirname(project), 'gone');
  mkdirSync(gone);
  mkdirSync(join(copy.folder, 'packages'));
  symlinkSync(dirname(copy.folder), join(copy.folder, 'packages/around'), 'junction');
  symlinkSync(copy.folder, join(copy.folder, 'packages/itself'), 'junction');
  symlinkSync(gone, join(copy.folder, 'packages/gone'), 'junction');
  symlinkSync(outside, join(copy.folder, 'linked'), 'junction');
  rmdirSync(gone);
  await removeCopy(project, copy);
  expect([existsSync(copy.folder), readdirSync(neighbour), readFileSync(join(project, 'page.txt'), 'utf8')]).toEqual([false, ['mine.txt'], 'main']);
  isWhole();
});

test('a link that is in a commit goes with the copy too, and nothing behind it', async ({ skip }) => {
  const { project, copy, outside, isWhole } = await copyAndOutside();
  git(project, 'config', 'core.symlinks', 'true');
  try {
    symlinkSync(outside, join(copy.folder, 'shared'), 'dir');
  } catch {
    // Windows makes such links only in developer mode. A junction is never in a commit as a link.
    skip();
  }
  save(copy.folder, 'a link');
  await removeCopy(project, copy);
  expect(existsSync(copy.folder)).toBe(false);
  isWhole();
});

test('a copy with a link that can not be taken away stays, and lgtm names the link', async () => {
  const { project, copy, outside, isWhole } = await copyAndOutside();
  const link = join(copy.folder, 'packages/shop-tools');
  mkdirSync(dirname(link));
  symlinkSync(outside, link, 'junction');
  const isWindows = process.platform === 'win32';
  const rights = (...args: string[]) => execFileSync('icacls', args, { stdio: 'ignore' });
  if (isWindows) {
    rights(link, '/deny', '*S-1-1-0:(DE)', '/L');
    rights(dirname(link), '/deny', '*S-1-1-0:(DC)');
  } else chmodSync(dirname(link), 0o555);
  try {
    await expect(removeCopy(project, copy)).rejects.toThrow(`${copy.folder} was kept, because the link packages/shop-tools in it can't be taken away`);
    isWhole();
    expect([lstatSync(link).isSymbolicLink(), readFileSync(join(copy.folder, 'page.txt'), 'utf8')]).toEqual([true, 'main']);
  } finally {
    if (isWindows) {
      rights(link, '/reset', '/L');
      rights(dirname(link), '/reset');
    } else chmodSync(dirname(link), 0o755);
    unlinkSync(link);
  }
});

test('an install never empties the packages of another folder that are linked into a copy', async () => {
  const { copy, outside, isWhole } = await copyAndOutside();
  const pack = { name: 'made-up', version: '1.0.0' };
  for (const inner of ['.', 'tools']) {
    const folder = join(copy.folder, inner);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, 'package.json'), JSON.stringify(pack));
    writeFileSync(join(folder, 'package-lock.json'), JSON.stringify({ ...pack, lockfileVersion: 3, packages: { '': pack } }));
  }
  save(copy.folder, 'packages');
  symlinkSync(outside, join(copy.folder, 'node_modules'), 'junction');
  mkdirSync(join(copy.folder, 'tools/node_modules/@shop'), { recursive: true });
  for (const inside of ['one', '@shop/two']) symlinkSync(outside, join(copy.folder, 'tools/node_modules', inside), 'junction');
  await installPackages(copy.folder);
  isWhole();
});

test('a copy that is a link itself stays, with what it leads to', async () => {
  const { project, copy, isWhole } = await copyAndOutside();
  const moved = join(dirname(project), 'moved');
  renameSync(copy.folder, moved);
  symlinkSync(moved, copy.folder, 'junction');
  await expect(removeCopy(project, copy)).rejects.toThrow(`${copy.folder} is a link to another place and was kept`);
  expect(readFileSync(join(moved, 'page.txt'), 'utf8')).toBe('main');
  isWhole();
  unlinkSync(copy.folder);
});
});

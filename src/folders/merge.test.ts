import { execFileSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { beforeEach, describe, expect, test } from 'vitest';
import { NeedsYou } from '../core/landing.ts';
import { mergeStateOf } from './copy.ts';
import { backToTarget, baseOf, branchHere, joinWork, mergeTrouble, moveTarget, newestTarget, picturesCopy, picturesFolder, putTogether, removeEnvFiles, startOf, type Together, togetherFolder } from './merge.ts';

const HERE = { kind: 'here' } as const;
let project: string;
const git = (folder: string, ...args: string[]) => execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const read = (file: string, folder = project) => readFileSync(join(folder, file), 'utf8');
const at = (name: string) => git(project, 'rev-parse', name);

/** Commits one file on a branch without touching the project's folder. */
function commitOn(branch: string, file: string, text: string, from = 'main'): string {
  const folder = join(mkdtempSync(join(tmpdir(), 'lgtm-merge-')), 'copy');
  const isNew = !git(project, 'branch', '--list', branch);
  git(project, 'worktree', 'add', '-q', '--force', ...(isNew ? ['-b', branch, folder, from] : [folder, branch]));
  writeFileSync(join(folder, file), text);
  git(folder, 'add', '.');
  git(folder, 'commit', '-qm', `${file} on ${branch}`);
  const commit = git(folder, 'rev-parse', 'HEAD');
  git(project, 'worktree', 'remove', '--force', folder);
  return commit;
}
const together = async (commit: string, target = 'main') => putTogether(project, commit, 'Merge lgtm task 1: Filter', 'leave', await branchHere(project, target));
function ready(result: Together) {
  if (result.state !== 'ready') throw new Error(result.state);
  return result;
}

beforeEach(() => {
  project = join(mkdtempSync(join(tmpdir(), 'lgtm-merge-')), 'shop');
  mkdirSync(project);
  git(project, 'init', '-qb', 'main');
  for (const [name, value] of [['user.name', 't'], ['user.email', 't@example.com'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']] as const) git(project, 'config', name, value);
  writeFileSync(join(project, 'page.txt'), 'first\n');
  git(project, 'add', '.');
  git(project, 'commit', '-qm', 'first');
});

test('the work is put on the newest main in a separate folder, and main moves only later, to exactly that commit', async () => {
  const work = commitOn('lgtm/task-1', 'work.txt', 'work');
  const main = commitOn('main', 'other.txt', 'other task');
  git(project, 'reset', '-q', '--hard');
  const { folder, commit, into } = ready(await together(work));
  expect([folder, into]).toEqual([togetherFolder(project), 'main']);
  expect([read('work.txt', folder), read('other.txt', folder)]).toEqual(['work', 'other task']);
  expect(at('main')).toBe(main);
  expect(existsSync(join(project, 'work.txt'))).toBe(false);

  expect(await moveTarget(project, 'main', commit)).toEqual({ state: 'merged', into: 'main' });
  expect(at('main')).toBe(commit);
  expect(read('work.txt')).toBe('work');
  expect(git(project, 'status', '--porcelain')).toBe('');
  expect(git(project, 'log', '-1', '--format=%s')).toBe('Merge lgtm task 1: Filter');
  // Once more after a crash, also when main went on meanwhile.
  await moveTarget(project, 'main', commit);
  commitOn('main', 'later.txt', 'later');
  const later = at('main');
  await moveTarget(project, 'main', commit);
  expect(at('main')).toBe(later);
});

test('lgtm never pushes: the branches on the server stay as they were', async () => {
  const server = join(mkdtempSync(join(tmpdir(), 'lgtm-server-')), 'shop.git');
  git(project, 'clone', '-q', '--bare', project, server);
  git(project, 'remote', 'add', 'origin', server);
  git(project, 'fetch', '-q');
  git(project, 'remote', 'set-head', 'origin', 'main');
  git(project, 'branch', '-q', '--set-upstream-to=origin/main');
  const before = git(server, 'for-each-ref');
  const { commit } = ready(await together(commitOn('lgtm/task-1', 'work.txt', 'work')));
  await moveTarget(project, 'main', commit);
  expect(at('main')).toBe(commit);
  expect(git(server, 'for-each-ref')).toBe(before);
});

test('a clash names the files, and the folder is clean for the next task', async () => {
  const work = commitOn('lgtm/task-1', 'page.txt', 'mine\n');
  const next = commitOn('lgtm/task-2', 'next.txt', 'next');
  const main = commitOn('main', 'page.txt', 'theirs\n');
  expect(await together(work)).toEqual({ state: 'clash', into: 'main', files: ['page.txt'] });
  expect(at('main')).toBe(main);
  writeFileSync(join(togetherFolder(project), 'left over.txt'), 'x');
  const { folder } = ready(await together(next));
  expect(read('page.txt', folder)).toBe('theirs\n');
  expect(git(folder, 'status', '--porcelain')).toBe('');
});

test('main is not moved when it got other commits after the test', async () => {
  const { commit } = ready(await together(commitOn('lgtm/task-1', 'work.txt', 'work')));
  const main = commitOn('main', 'other.txt', 'other');
  expect(await moveTarget(project, 'main', commit)).toEqual({ state: 'moved', into: 'main' });
  expect(at('main')).toBe(main);
});

test('unsaved work that the merge would overwrite stays, and is named. Other unsaved work does not matter', async () => {
  const { commit } = ready(await together(commitOn('lgtm/task-1', 'page.txt', 'work\n')));
  const main = at('main');
  writeFileSync(join(project, 'page.txt'), 'unsaved\n');
  writeFileSync(join(project, 'notes.txt'), 'my notes');
  expect(await moveTarget(project, 'main', commit)).toEqual({ state: 'in the way', into: 'main', folder: project.replaceAll('\\', '/'), files: ['page.txt'] });
  expect([at('main'), read('page.txt')]).toEqual([main, 'unsaved\n']);
  git(project, 'checkout', '-q', 'page.txt');
  expect((await moveTarget(project, 'main', commit)).state).toBe('merged');
  expect([read('page.txt'), read('notes.txt')]).toEqual(['work\n', 'my notes']);
});

test('a file that Git ignores in your folder is never replaced by one with the same name', async () => {
  writeFileSync(join(project, '.gitignore'), 'own.json\n');
  git(project, 'add', '.');
  git(project, 'commit', '-qm', 'ignore');
  writeFileSync(join(project, 'own.json'), 'my own values');
  const work = commitOn('lgtm/task-1', '.gitignore', '');
  commitOn('lgtm/task-1', 'own.json', 'values of the task');
  expect((await mergeTrouble(project, at('lgtm/task-1'), 'main', HERE))?.unsaved).toEqual(['own.json']);
  expect(await moveTarget(project, 'main', ready(await together(at('lgtm/task-1'))).commit)).toMatchObject({ state: 'in the way', files: ['own.json'] });
  expect(read('own.json')).toBe('my own values');
  expect(work).not.toBe(at('main'));
});

/** Git ignores `own` and `*.local` in your folder, and a branch has this file all the same. */
function ignoredHere(mine: string, theirs: string): string {
  writeFileSync(join(project, '.gitignore'), 'own\n*.local\n');
  git(project, 'add', '.');
  git(project, 'commit', '-qm', 'ignore');
  git(project, 'switch', '-qc', 'lgtm/task-1-2');
  mkdirSync(dirname(join(project, theirs)), { recursive: true });
  writeFileSync(join(project, theirs), 'theirs');
  git(project, 'add', '-f', theirs);
  git(project, 'commit', '-qm', 'theirs');
  git(project, 'switch', '-q', 'main');
  mkdirSync(dirname(join(project, mine)), { recursive: true });
  writeFileSync(join(project, mine), 'the only copy');
  return at('lgtm/task-1-2');
}
const SHAPES = [['the same file', 'seed.local', 'seed.local'], ['a file where the other one has a folder', 'own', 'own/a.txt'], ['a folder where the other one has a file', 'own/a.txt', 'own']];

test.each(SHAPES)('ignored files survive when your folder moves on or goes back to the target: %s', async (_, mine, theirs) => {
  const tip = ignoredHere(mine, theirs);
  const { commit } = ready(await together(tip));
  expect(await moveTarget(project, 'main', commit)).toMatchObject({ state: 'in the way', files: [theirs.startsWith(mine) ? mine : theirs] });
  git(project, 'switch', '-qc', 'lgtm/task-1');
  await backToTarget(project, 'lgtm/task-1', 'lgtm/task-1-2');
  expect([git(project, 'branch', '--show-current'), read(mine)]).toEqual(['lgtm/task-1', 'the only copy']);
});

test.each(SHAPES)('ignored files survive when lgtm joins the work of another agent, also when both clash: %s', async (_, mine, theirs) => {
  const tip = ignoredHere(mine, theirs);
  const refused = { state: 'clash', files: [], why: expect.stringContaining(theirs.startsWith(mine) ? mine : theirs) };
  expect(await joinWork(project, 'main', tip, 'm')).toMatchObject(refused);
  expect(read(mine)).toBe('the only copy');

  const clashing = commitOn('lgtm/task-1-2', 'page.txt', 'theirs\n');
  writeFileSync(join(project, 'page.txt'), 'mine\n');
  git(project, 'commit', '-qam', 'mine');
  expect(await joinWork(project, 'main', clashing, 'm')).toMatchObject(refused);
  expect([read(mine), git(project, 'status', '--porcelain')]).toEqual(['the only copy', '']);
});

/** A branch has the file `src/list` in the place of a folder. */
function fileForFolder(): string {
  git(project, 'switch', '-qc', 'lgtm/task-1-2');
  rmSync(join(project, 'src/list'), { recursive: true, force: true });
  mkdirSync(join(project, 'src'), { recursive: true });
  writeFileSync(join(project, 'src/list'), 'now a file');
  git(project, 'add', '-A');
  git(project, 'commit', '-qm', 'a file');
  git(project, 'switch', '-q', 'main');
  return at('lgtm/task-1-2');
}
/** Your folder has `src/list/`, and Git ignores each `.local` file. */
function folderHere(): void {
  mkdirSync(join(project, 'src/list'), { recursive: true });
  writeFileSync(join(project, 'src/list/a.ts'), 'a');
  writeFileSync(join(project, '.gitignore'), '*.local\n');
  git(project, 'add', '.');
  git(project, 'commit', '-qm', 'a folder');
}

test.each([['the folder is in a commit', folderHere], ['the folder is empty', () => {}]])('a folder in which every file is in a commit is not in the way of a file: %s', async (_, before) => {
  before();
  const tip = fileForFolder();
  mkdirSync(join(project, 'src/list/nothing/here'), { recursive: true });
  expect(await mergeTrouble(project, tip, 'main', HERE)).toBeNull();
  const { commit } = ready(await together(tip));
  expect(await joinWork(project, 'main', tip, 'm')).toEqual({ state: 'joined' });
  expect(read('src/list')).toBe('now a file');

  git(project, 'reset', '-q', '--hard', 'HEAD^1');
  expect(await moveTarget(project, 'main', commit)).toMatchObject({ state: 'merged' });
  expect(read('src/list')).toBe('now a file');
});

test.each(['src/list/seed.local', 'src/list/deep/seed.local', 'src/list/new.ts'])('a folder with a file that is in no commit stays in the way: %s', async (mine) => {
  folderHere();
  const tip = fileForFolder();
  mkdirSync(dirname(join(project, mine)), { recursive: true });
  writeFileSync(join(project, mine), 'the only copy');
  expect((await mergeTrouble(project, tip, 'main', HERE))?.unsaved).toContain('src/list');
  expect(await joinWork(project, 'main', tip, 'm')).toMatchObject({ state: 'clash', why: expect.stringContaining('src/list') });
  expect(read(mine)).toBe('the only copy');
});

test.runIf(process.platform === 'win32')('that holds also where the folder has its name in other letters', async () => {
  folderHere();
  git(project, 'mv', 'src/list', 'src/other');
  git(project, 'commit', '-qm', 'gone');
  const tip = fileForFolder();
  mkdirSync(join(project, 'src/LIST'));
  writeFileSync(join(project, 'src/LIST/seed.local'), 'the only copy');
  expect(await joinWork(project, 'main', tip, 'm')).toMatchObject({ state: 'clash', why: expect.stringContaining('src/list') });
  expect(read('src/LIST/seed.local')).toBe('the only copy');
});

test.each(['src/list', 'src/list/inner'])('a file in a repository inside stays in the way, because Git does not look in there: %s', async (inner) => {
  const [list, aside] = [join(project, inner), join(dirname(project), `${basename(project)}-aside`)];
  mkdirSync(list, { recursive: true });
  git(list, 'init', '-q');
  git(list, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'inside', '--allow-empty');
  git(project, 'add', inner);
  git(project, 'commit', '-qm', 'a repository inside');
  renameSync(list, aside);
  const tip = fileForFolder();
  rmSync(list, { recursive: true, force: true });
  renameSync(aside, list);
  writeFileSync(join(list, '.git/info/exclude'), '*.local\n');
  writeFileSync(join(list, 'seed.local'), 'the only copy');
  expect(git(project, 'status', '--porcelain')).toBe('');
  expect((await mergeTrouble(project, tip, 'main', HERE))?.unsaved).toContain('src/list');
  expect(await joinWork(project, 'main', tip, 'm')).toMatchObject({ state: 'clash', why: expect.stringContaining('src/list') });
  const { commit } = ready(await together(tip));
  expect(await moveTarget(project, 'main', commit)).toMatchObject({ state: 'in the way', files: ['src/list'] });
  expect(read(`${inner}/seed.local`)).toBe('the only copy');
  // Once it is empty, nothing can get lost.
  rmSync(list, { recursive: true, force: true });
  mkdirSync(list);
  expect(await joinWork(project, 'main', tip, 'm')).toEqual({ state: 'joined' });
});

test('a repository inside that only moves to another commit is not in the way', async () => {
  const list = join(project, 'src/list');
  mkdirSync(list, { recursive: true });
  git(list, 'init', '-q');
  const commitInside = () => git(list, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'inside', '--allow-empty');
  commitInside();
  git(project, 'add', 'src/list');
  git(project, 'commit', '-qm', 'a repository inside');
  const first = git(list, 'rev-parse', 'HEAD');
  git(project, 'switch', '-qc', 'lgtm/task-1-2');
  commitInside();
  git(project, 'add', 'src/list');
  git(project, 'commit', '-qm', 'its next commit');
  git(project, 'switch', '-q', 'main');
  git(list, 'checkout', '-q', first);
  expect(await joinWork(project, 'main', at('lgtm/task-1-2'), 'm')).toEqual({ state: 'joined' });
});

/** A repository in `src/list` with two commits. The project has the first one, and a branch for each later step. */
function repositoryInside(): { list: string; first: string } {
  const list = join(project, 'src/list');
  mkdirSync(list, { recursive: true });
  git(list, 'init', '-q');
  const commitInside = () => git(list, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit', '-qm', 'inside', '--allow-empty');
  commitInside();
  git(project, 'add', 'src/list');
  git(project, 'commit', '-qm', 'a repository inside');
  const first = git(list, 'rev-parse', 'HEAD');
  for (const step of ['one', 'two']) {
    git(project, 'switch', '-qc', step);
    commitInside();
    git(project, 'add', 'src/list');
    git(project, 'commit', '-qm', step);
  }
  git(project, 'switch', '-q', 'main');
  git(list, 'checkout', '-q', first);
  return { list, first };
}

test('a merge here goes on where Git loses nothing: a repository inside moves on for the second time', async () => {
  const { list, first } = repositoryInside();
  for (const step of ['one', 'two']) expect(await moveTarget(project, 'main', ready(await together(at(step))).commit)).toMatchObject({ state: 'merged' });
  // Git never moves the folder of such a repository, so it still shows as changed.
  expect(git(list, 'rev-parse', 'HEAD')).toBe(first);
});

test('a merge here goes on where Git loses nothing: you have the same files staged already, or deleted one that goes away', async () => {
  folderHere();
  git(project, 'switch', '-qc', 'lgtm/task-1');
  rmSync(join(project, 'src/list/a.ts'));
  writeFileSync(join(project, 'page.txt'), 'of the task\n');
  git(project, 'commit', '-qam', 'work');
  git(project, 'switch', '-q', 'main');
  const { commit } = ready(await together(at('lgtm/task-1')));
  git(project, 'checkout', 'lgtm/task-1', '--', 'page.txt');
  rmSync(join(project, 'src/list/a.ts'));
  expect(await moveTarget(project, 'main', commit)).toMatchObject({ state: 'merged' });
  expect(git(project, 'status', '--porcelain')).toBe('');
});

describe('where Git makes real links', () => {
  /** A commit has `other`, a link to the folder `src`. */
  beforeEach(() => {
    git(project, 'config', 'core.symlinks', 'true');
    folderHere();
    symlinkSync(join(project, 'src'), join(project, 'other'), 'junction');
    const link = execFileSync('git', ['-C', project, 'hash-object', '-w', '--stdin'], { encoding: 'utf8', input: 'src' }).trim();
    git(project, 'update-index', '--add', '--cacheinfo', `120000,${link},other`);
    git(project, 'commit', '-qm', 'a link');
  });

  test('a join keeps a link that is in a commit', async () => {
    const tip = commitOn('lgtm/task-1-2', 'mail.txt', 'mail');
    expect(await joinWork(project, 'main', tip, 'm')).toEqual({ state: 'joined' });
    expect(lstatSync(join(project, 'other')).isSymbolicLink()).toBe(true);
  });

  test('a link that becomes a real folder is not in the way, and nothing behind it is touched', async () => {
    git(project, 'switch', '-qc', 'lgtm/task-1');
    unlinkSync(join(project, 'other'));
    mkdirSync(join(project, 'other/list'), { recursive: true });
    writeFileSync(join(project, 'other/list/a.ts'), 'of the task');
    git(project, 'add', '-A');
    git(project, 'commit', '-qm', 'a folder');
    git(project, 'switch', '-q', 'main');
    const { commit } = ready(await together(at('lgtm/task-1')));
    expect(await moveTarget(project, 'main', commit)).toMatchObject({ state: 'merged' });
    expect([read('other/list/a.ts'), read('src/list/a.ts')]).toEqual(['of the task', 'a']);
  });
});

test.runIf(process.platform === 'win32')('a staged file in a folder with its name in other letters stays in the way', async () => {
  folderHere();
  git(project, 'mv', 'src/list', 'src/other');
  git(project, 'commit', '-qm', 'gone');
  const tip = fileForFolder();
  mkdirSync(join(project, 'src/LIST'));
  writeFileSync(join(project, 'src/LIST/new.ts'), 'the only copy');
  git(project, 'add', '.');
  expect((await mergeTrouble(project, tip, 'main', HERE))?.unsaved).toContain('src/list');
  const { commit } = ready(await together(tip));
  expect(await moveTarget(project, 'main', commit)).toMatchObject({ state: 'in the way', files: expect.arrayContaining(['src/list']) });
  expect(read('src/LIST/new.ts')).toBe('the only copy');
});

test.runIf(process.platform === 'win32')('an umlaut in other letters is the same folder too', async () => {
  folderHere();
  git(project, 'switch', '-qc', 'lgtm/task-1-2');
  writeFileSync(join(project, 'src/l\u00e4den'), 'now a file');
  git(project, 'add', '-A');
  git(project, 'commit', '-qm', 'a file');
  git(project, 'switch', '-q', 'main');
  mkdirSync(join(project, 'src/L\u00c4DEN'));
  writeFileSync(join(project, 'src/L\u00c4DEN/seed.local'), 'the only copy');
  expect(await joinWork(project, 'main', at('lgtm/task-1-2'), 'm')).toMatchObject({ state: 'clash', why: expect.stringContaining('src/l\u00e4den') });
  expect(read('src/L\u00c4DEN/seed.local')).toBe('the only copy');
});

test('a file that one agent took out of Git and kept is in the way of nobody', async () => {
  git(project, 'switch', '-qc', 'lgtm/task-1-2');
  writeFileSync(join(project, 'other.txt'), 'x');
  git(project, 'add', '.');
  git(project, 'commit', '-qm', 'other');
  git(project, 'switch', '-q', 'main');
  git(project, 'rm', '-q', '--cached', 'page.txt');
  writeFileSync(join(project, '.gitignore'), 'page.txt\n');
  git(project, 'add', '.');
  git(project, 'commit', '-qm', 'page.txt is only mine');
  expect(await joinWork(project, 'main', at('lgtm/task-1-2'), 'm')).toEqual({ state: 'joined' });
  expect([read('page.txt'), read('other.txt')]).toEqual(['first\n', 'x']);
});

test('work that is in the branch already counts as joined, also when somebody left another merge open there', async () => {
  const tip = commitOn('lgtm/task-1-2', 'other.txt', 'x');
  git(project, 'merge', '-q', '--no-ff', '-m', 'm', tip);
  const open = commitOn('lgtm/task-1-3', 'page.txt', 'theirs\n');
  git(project, 'merge', '-q', '--no-ff', '--no-commit', open);
  expect(await joinWork(project, 'main', tip, 'm')).toEqual({ state: 'joined' });
  expect(at('MERGE_HEAD')).toBe(open);
  expect(await joinWork(project, 'main', open, 'm')).toMatchObject({ state: 'clash' });
});

test('before the yes you can see which unsaved files a merge would overwrite', async () => {
  const work = commitOn('lgtm/task-1', 'page.txt', 'mine\n');
  const folder = project.replaceAll('\\', '/');
  expect(await mergeTrouble(project, work, 'main', HERE)).toBeNull();

  writeFileSync(join(project, 'page.txt'), 'unsaved\n');
  writeFileSync(join(project, 'notes.txt'), 'my notes');
  expect(await mergeTrouble(project, work, 'main', HERE)).toEqual({ into: 'main', clash: [], unsaved: ['page.txt'], folder });
  // Nobody has the main branch open, so there is no folder with unsaved work.
  git(project, 'switch', '-q', '-c', 'elsewhere');
  expect(await mergeTrouble(project, work, 'main', HERE)).toBeNull();
});

test('before the yes you can see whether a merge would clash, and nothing is changed for that', async () => {
  const folder = project.replaceAll('\\', '/');
  const work = commitOn('lgtm/task-1', 'page.txt', 'mine\n');
  const main = commitOn('main', 'page.txt', 'theirs\n');
  git(project, 'reset', '-q', '--hard');
  const before = git(project, 'status', '--porcelain');
  expect(await mergeTrouble(project, work, 'main', HERE)).toEqual({ into: 'main', clash: ['page.txt'], unsaved: [], folder });
  expect([at('main'), read('page.txt'), git(project, 'status', '--porcelain')]).toEqual([main, 'theirs\n', before]);
  expect(existsSync(togetherFolder(project))).toBe(false);
});

test('a new file in the place where the merge needs a folder is in the way too', async () => {
  const folder = join(mkdtempSync(join(tmpdir(), 'lgtm-merge-')), 'copy');
  git(project, 'worktree', 'add', '-q', '-b', 'lgtm/task-1', folder);
  mkdirSync(join(folder, 'docs'));
  writeFileSync(join(folder, 'docs/a \u0e01.txt'), 'x');
  git(folder, 'add', '.');
  git(folder, 'commit', '-qm', 'docs');
  writeFileSync(join(project, 'docs'), 'mine');
  expect(await mergeTrouble(project, git(folder, 'rev-parse', 'HEAD'), 'main', HERE)).toMatchObject({ unsaved: ['docs'] });
});

test('work that is in main already is not merged again, also when it was squashed', async () => {
  const work = commitOn('lgtm/task-1', 'work.txt', 'work');
  commitOn('main', 'work.txt', 'work');
  expect(await together(work)).toEqual({ state: 'nothing', into: 'main' });
  expect(existsSync(togetherFolder(project))).toBe(false);
});

test('the normal folder goes back to main after the merge, but not with unsaved changes', async () => {
  const work = commitOn('lgtm/task-1', 'work.txt', 'work');
  git(project, 'switch', '-q', 'lgtm/task-1');
  const { commit } = ready(await together(work));
  await moveTarget(project, 'main', commit);
  expect(at('main')).toBe(commit);

  writeFileSync(join(project, 'page.txt'), 'unsaved\n');
  await backToTarget(project, 'lgtm/task-1', 'main');
  expect(git(project, 'branch', '--show-current')).toBe('lgtm/task-1');
  git(project, 'checkout', '-q', 'page.txt');
  await backToTarget(project, 'lgtm/task-9', 'main');
  expect(git(project, 'branch', '--show-current')).toBe('lgtm/task-1');
  await backToTarget(project, 'lgtm/task-1', 'main');
  expect(git(project, 'branch', '--show-current')).toBe('main');
  expect(git(project, 'rev-parse', 'HEAD')).toBe(commit);
});

test('a folder that somebody deleted is made again, and one that somebody works in is left alone', async () => {
  const work = commitOn('lgtm/task-1', 'work.txt', 'work');
  const { folder } = ready(await together(work));
  rmSync(folder, { recursive: true, force: true });
  expect(read('work.txt', ready(await together(work)).folder)).toBe('work');

  git(folder, 'switch', '-qc', 'mine');
  writeFileSync(join(folder, 'page.txt'), 'mine');
  await expect(together(work)).rejects.toThrow('is on the branch mine');
  expect(read('page.txt', folder)).toBe('mine');
});

test('the copy for pictures loses every .env file that Git does not track, and never gets the one of your folder', async () => {
  writeFileSync(join(project, '.gitignore'), '.env*\n!.env.defaults\nnode_modules\n');
  writeFileSync(join(project, '.env.defaults'), 'COLOUR=red');
  git(project, 'add', '.');
  git(project, 'commit', '-qm', 'settings');
  writeFileSync(join(project, '.env'), 'KEY=production');
  const folder = await picturesCopy(project, at('main'), 'leave');
  expect(folder).toBe(picturesFolder(project));
  expect(existsSync(join(folder, '.env'))).toBe(false);

  for (const inner of ['api', 'node_modules/tool']) mkdirSync(join(folder, inner), { recursive: true });
  for (const file of ['.env', '.env.local', 'api/.env.production', 'node_modules/tool/.env']) writeFileSync(join(folder, file), 'KEY=production');
  // A link is how some projects share one .env between copies. Windows allows links only in developer mode.
  try {
    symlinkSync(join(project, '.env'), join(folder, 'api/.env'));
  } catch {}
  await picturesCopy(project, at('main'), 'leave');
  expect(['.env', '.env.local', 'api/.env.production', 'api/.env'].filter((file) => existsSync(join(folder, file)))).toEqual([]);
  expect([read('.env.defaults', folder), read('node_modules/tool/.env', folder), read('.env')]).toEqual(['COLOUR=red', 'KEY=production', 'KEY=production']);

  await picturesCopy(project, at('main'), 'copy');
  expect(read('.env', folder)).toBe('KEY=production');
});

/** A folder outside the project, with work of somebody else. */
function outside(...names: string[]): { folder: string; isWhole: () => void } {
  const folder = mkdtempSync(join(tmpdir(), 'lgtm-outside-'));
  mkdirSync(join(folder, 'deep'));
  const files = ['mine.txt', 'deep/mine.txt', ...names];
  for (const name of files) writeFileSync(join(folder, name), 'mine');
  return { folder, isWhole: () => expect(files.map((name) => existsSync(join(folder, name)) && read(name, folder))).toEqual(files.map(() => 'mine')) };
}

test('the test folder is emptied for the next task without touching what a link in it leads to', async () => {
  mkdirSync(join(project, 'lib'));
  writeFileSync(join(project, 'lib/mine.txt'), 'lib');
  git(project, 'add', '.');
  git(project, 'commit', '-qm', 'lib');
  const { folder } = ready(await together(commitOn('lgtm/task-1', 'work.txt', 'work')));
  mkdirSync(join(project, 'tools'));
  writeFileSync(join(project, 'tools/mine.txt'), 'tools');
  git(project, 'add', '.');
  git(project, 'commit', '-qm', 'tools');
  const next = commitOn('lgtm/task-2', 'reports', 'one file');

  // In this order: a folder of the old commit, a folder of the newest main, in place of a file of the task, a new one, and one that Git ignores.
  const { folder: theirs, isWhole } = outside();
  writeFileSync(join(project, '.git/info/exclude'), 'tools\nreports\ncache\n');
  rmSync(join(folder, 'lib'), { recursive: true });
  mkdirSync(join(folder, 'reports'));
  for (const name of ['lib', 'tools', 'reports/linked', 'new', 'cache']) symlinkSync(theirs, join(folder, name), 'junction');
  ready(await together(next));
  isWhole();
  expect(['lib/mine.txt', 'tools/mine.txt', 'reports'].map((name) => read(name, folder))).toEqual(['lib', 'tools', 'one file']);
  expect([existsSync(join(folder, 'new')), readdirSync(join(folder, 'cache')).sort()]).toEqual([false, ['deep', 'mine.txt']]);
  unlinkSync(join(folder, 'cache'));
});

test('an .env file behind a link stays where it is, and the copy for pictures loses only the link', async () => {
  const { folder: theirs, isWhole } = outside('.env', 'deep/.env.local');
  const folder = await picturesCopy(project, at('main'), 'leave');
  for (const name of ['shared', '.env.d']) symlinkSync(theirs, join(folder, name), 'junction');
  await removeEnvFiles(folder);
  isWhole();
  expect(['shared', '.env.d'].filter((name) => existsSync(join(folder, name)))).toEqual([]);
});

test('the copy for pictures is not taken from somebody, and files in its place stay', async () => {
  mkdirSync(picturesFolder(project), { recursive: true });
  writeFileSync(join(picturesFolder(project), 'holiday.png'), 'mine');
  await expect(picturesCopy(project, at('main'), 'leave')).rejects.toThrow('already exists');
  expect(read('holiday.png', picturesFolder(project))).toBe('mine');
  rmSync(picturesFolder(project), { recursive: true });

  const folder = await picturesCopy(project, at('main'), 'leave');
  git(folder, 'switch', '-qc', 'mine');
  writeFileSync(join(folder, 'page.txt'), 'mine');
  await expect(picturesCopy(project, at('main'), 'leave')).rejects.toThrow('is on the branch mine');
  expect(read('page.txt', folder)).toBe('mine');
});

test('after main is merged into a task, its page shows only its own changes', async () => {
  const start = at('main');
  commitOn('lgtm/task-1', 'work.txt', 'work');
  git(project, 'switch', '-q', 'lgtm/task-1');
  expect(await baseOf(project, start, 'main')).toBe(start);
  const main = commitOn('main', 'other.txt', 'other');
  expect(await baseOf(project, start, 'main')).toBe(start);
  git(project, 'merge', '-q', '--no-edit', 'main');
  expect(await baseOf(project, start, 'main')).toBe(main);
  // Work that went straight onto main must not vanish from the page.
  git(project, 'switch', '-q', 'main');
  expect(await baseOf(project, start, 'main')).toBe(start);
});

/** You work on a feature branch in your own folder, and main went on without it. */
function onFeature(): { feature: string; main: string } {
  git(project, 'switch', '-qc', 'feature');
  const feature = commitOn('feature', 'feature.txt', 'feature');
  git(project, 'reset', '-q', '--hard');
  return { feature, main: commitOn('main', 'main.txt', 'main') };
}

test('work for a feature branch is tested with that branch and ends in it, and main stays where it is', async () => {
  const { feature, main } = onFeature();
  writeFileSync(join(project, 'notes.txt'), 'my notes');
  const work = commitOn('lgtm/task-1', 'work.txt', 'work', 'feature');
  const { folder, commit, into } = ready(await together(work, 'feature'));
  expect([into, git(folder, 'rev-parse', 'HEAD^1'), existsSync(join(folder, 'main.txt'))]).toEqual(['feature', feature, false]);
  expect(await moveTarget(project, 'feature', commit)).toEqual({ state: 'merged', into: 'feature' });
  expect([at('feature'), at('main'), read('work.txt'), read('notes.txt')]).toEqual([commit, main, 'work', 'my notes']);
  expect(git(project, 'status', '--porcelain')).toBe('?? notes.txt');
});

test('two tasks with different targets use the same test folder one after the other, and neither gets the code of the other', async () => {
  onFeature();
  const one = ready(await together(commitOn('lgtm/task-1', 'one.txt', '1', 'feature'), 'feature'));
  expect(existsSync(join(one.folder, 'feature.txt'))).toBe(true);
  const two = ready(await together(commitOn('lgtm/task-2', 'two.txt', '2')));
  expect([two.into, existsSync(join(two.folder, 'feature.txt')), existsSync(join(two.folder, 'one.txt')), existsSync(join(two.folder, 'main.txt'))]).toEqual(['main', false, false, true]);
});

test('a target that got other commits after the test is not moved, and one that is gone is never made again', async () => {
  onFeature();
  git(project, 'switch', '-q', 'main');
  const work = commitOn('lgtm/task-1', 'work.txt', 'work', 'feature');
  const { commit } = ready(await together(work, 'feature'));
  const theirs = commitOn('feature', 'theirs.txt', 'theirs');
  expect(await moveTarget(project, 'feature', commit)).toEqual({ state: 'moved', into: 'feature' });
  expect(at('feature')).toBe(theirs);

  git(project, 'branch', '-qm', 'feature', 'renamed');
  for (const step of [() => together(work, 'feature'), () => moveTarget(project, 'feature', commit), () => startOf(project, 'feature', HERE)]) {
    const error = await step().catch((one: unknown) => one);
    expect(error).toBeInstanceOf(NeedsYou);
    expect((error as Error).message).toContain('There is no branch feature on this computer any more');
  }
  expect([git(project, 'branch', '--list', 'feature'), at('renamed')]).toEqual(['', theirs]);
});

test('before the yes a clash is looked for with the target, and not with main', async () => {
  onFeature();
  commitOn('main', 'page.txt', 'changed on main\n');
  const work = commitOn('lgtm/task-1', 'page.txt', 'mine\n', 'feature');
  expect(await mergeTrouble(project, work, 'feature', HERE)).toBeNull();
  commitOn('feature', 'page.txt', 'changed on feature\n');
  git(project, 'reset', '-q', '--hard');
  expect(await mergeTrouble(project, work, 'feature', HERE)).toMatchObject({ into: 'feature', clash: ['page.txt'] });
});

test('the page of a task on a feature branch does not show what that branch got from others', async () => {
  const { feature } = onFeature();
  commitOn('lgtm/task-1', 'work.txt', 'work', 'feature');
  git(project, 'switch', '-q', 'lgtm/task-1');
  const theirs = commitOn('feature', 'theirs.txt', 'theirs');
  git(project, 'merge', '-q', '--no-edit', 'feature');
  expect(await baseOf(project, feature, 'feature')).toBe(theirs);
});

/** The project gets an origin whose main branch has one more commit. Nobody here fetched it yet. */
function originAhead(): { server: string; theirs: string } {
  const server = join(mkdtempSync(join(tmpdir(), 'lgtm-server-')), 'shop.git');
  git(project, 'clone', '-q', '--bare', project, server);
  git(project, 'remote', 'add', 'origin', server);
  const theirs = git(server, '-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit-tree', '-p', 'main', '-m', 'theirs', 'main^{tree}');
  git(server, 'update-ref', 'refs/heads/main', theirs);
  return { server, theirs };
}

test('a task for main begins with the newer one of main here and main at origin, and nothing here moves for that', async () => {
  const first = at('main');
  const { theirs } = originAhead();
  expect(await startOf(project, 'main', HERE)).toBe(theirs);
  expect(at('main')).toBe(first);
  // Both have own commits now, so it is the one that the landing merges into.
  const mine = commitOn('main', 'mine.txt', 'mine');
  expect(await startOf(project, 'main', HERE)).toBe(mine);
  expect(await startOf(project, 'main', null)).toBe(mine);
  expect(await startOf(project, 'main', { kind: 'branch' })).toBe(theirs);
});

test('an origin that does not answer stops no start, and neither does a project without one', async () => {
  expect(await startOf(project, 'main', HERE)).toBe(at('main'));
  git(project, 'remote', 'add', 'origin', join(project, 'nowhere'));
  expect(await startOf(project, 'main', { kind: 'branch' })).toBe(at('main'));
});

test('a task for a feature branch begins with what this computer has, also when origin has more', async () => {
  const { feature } = onFeature();
  const { server, theirs } = originAhead();
  git(server, 'update-ref', 'refs/heads/feature', theirs);
  git(project, 'fetch', '-q');
  expect(await startOf(project, 'feature', HERE)).toBe(feature);
});

test.each([
  ['a rebase', ['rebase', '-q', '--exec', 'false', 'HEAD~1'], ['rebase', '--abort']],
  ['a bisect', ['bisect', 'start', 'HEAD', 'HEAD~2'], ['bisect', 'reset']],
])('a branch in the middle of %s is open in no folder, but lgtm leaves it alone and names the folder', async (doing, begin, takeBack) => {
  commitOn('feature', 'own.txt', 'own');
  const work = commitOn('lgtm/task-1', 'work.txt', 'work', commitOn('feature', 'more.txt', 'more'));
  const { commit } = ready(await together(work, 'feature'));
  const folder = join(mkdtempSync(join(tmpdir(), 'lgtm-merge-')), 'mine');
  git(project, 'worktree', 'add', '-q', folder, 'feature');
  const before = at('feature');
  // A rebase that stops ends with an error.
  try { git(folder, ...begin); } catch {}
  expect(git(folder, 'branch', '--show-current')).toBe('');

  for (const tried of [newestTarget(project, 'feature', HERE), moveTarget(project, 'feature', commit)]) {
    const error = await tried.catch((one: Error) => one);
    expect(error).toBeInstanceOf(NeedsYou);
    for (const words of ['mine', doing, `git ${takeBack.join(' ')}`]) expect((error as Error).message).toContain(words);
  }
  expect(at('feature')).toBe(before);

  git(folder, ...takeBack);
  expect((await newestTarget(project, 'feature', HERE)).commit).toBe(before);
  expect(await moveTarget(project, 'feature', commit)).toEqual({ state: 'merged', into: 'feature' });
  expect([at('feature'), git(folder, 'status', '--porcelain'), read('work.txt', folder)]).toEqual([commit, '', 'work']);
});

test.runIf(process.platform === 'win32')('a folder that is on "Feature" has the branch "feature" open, so the merge moves its files too', async () => {
  const { commit } = ready(await together(commitOn('lgtm/task-1', 'work.txt', 'work', commitOn('feature', 'own.txt', 'own')), 'feature'));
  git(project, 'switch', '-q', 'Feature');
  expect(await moveTarget(project, 'feature', commit)).toEqual({ state: 'merged', into: 'feature' });
  expect([read('work.txt'), git(project, 'status', '--porcelain'), at('HEAD')]).toEqual(['work', '', commit]);
  expect(git(project, 'for-each-ref', '--format=%(refname)', 'refs/heads/feature')).toBe('refs/heads/feature');
});

test.runIf(process.platform === 'win32')('no branch moves while Git has both "feature" and "Feature", until one of them has another name', async () => {
  const { commit } = ready(await together(commitOn('lgtm/task-1', 'work.txt', 'work', commitOn('feature', 'own.txt', 'own')), 'feature'));
  const [feature, main] = [at('feature'), at('main')];
  git(project, 'pack-refs', '--all');
  git(project, 'branch', 'Feature', 'main');
  git(project, 'pack-refs', '--all');
  // Now only "feature" is a file of its own. Git reads that one for "Feature" too, and "git branch -m" would take it.
  git(project, 'update-ref', 'refs/heads/feature', main);
  git(project, 'update-ref', 'refs/heads/feature', feature);
  const listed = () => git(project, 'for-each-ref', '--format=%(refname:short) %(objectname)', 'refs/heads').split('\n').filter((line) => /^feature/i.test(line));
  expect(listed()).toEqual([`Feature ${main}`, `feature ${feature}`]);

  await expect(newestTarget(project, 'feature', { kind: 'here' })).rejects.toThrow('This project has a branch Feature and a branch feature');
  await expect(moveTarget(project, 'feature', commit)).rejects.toThrow(/git pack-refs --all.*git branch -m Feature Feature-2/);
  expect(listed()).toEqual([`Feature ${main}`, `feature ${feature}`]);

  git(project, 'pack-refs', '--all');
  git(project, 'branch', '-m', 'Feature', 'Feature-2');
  expect(await moveTarget(project, 'feature', commit)).toEqual({ state: 'merged', into: 'feature' });
  expect(listed()).toEqual([`Feature-2 ${main}`, `feature ${commit}`]);
});

test.runIf(process.platform === 'win32')('a commit made on "Feature" is a commit on "feature", and is no second branch', async () => {
  commitOn('feature', 'own.txt', 'own');
  git(project, 'switch', '-q', 'Feature');
  git(project, 'commit', '-q', '--allow-empty', '-m', 'mine');
  const mine = at('HEAD');
  const { commit } = ready(await together(commitOn('lgtm/task-1', 'work.txt', 'work', mine), 'feature'));
  expect(await newestTarget(project, 'feature', { kind: 'here' })).toMatchObject({ commit: mine });
  expect(await moveTarget(project, 'feature', commit)).toEqual({ state: 'merged', into: 'feature' });
  expect([at('HEAD'), git(project, 'status', '--porcelain')]).toEqual([commit, '']);
});

test('work that went along with a squashed feature branch is in main, also when that branch is gone', async () => {
  commitOn('lgtm/task-1', 'work.txt', 'work', commitOn('feature', 'own.txt', 'own'));
  git(project, 'merge', '-q', '--squash', 'lgtm/task-1');
  git(project, 'commit', '-qm', 'squashed');
  git(project, 'branch', '-qD', 'feature');
  expect(await mergeStateOf(project, 'lgtm/task-1', 'feature')).toEqual({ state: 'merged', into: 'main' });
});

test('when the target is gone, the work is only on the branch of the task, unless another branch has it', async () => {
  commitOn('lgtm/task-1', 'work.txt', 'work', commitOn('feature', 'own.txt', 'own'));
  const state = () => mergeStateOf(project, 'lgtm/task-1', 'feature');
  expect(await state()).toEqual({ state: 'waiting', into: 'feature' });
  git(project, 'branch', '-qD', 'feature');
  expect(await state()).toEqual({ state: 'no-target', into: 'feature' });
  git(project, 'merge', '-q', 'lgtm/task-1');
  expect(await state()).toEqual({ state: 'merged', into: 'main' });
});

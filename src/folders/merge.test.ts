import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, test } from 'vitest';
import { backToMain, baseOf, mergeTrouble, moveMain, picturesCopy, picturesFolder, putTogether, type Together, togetherFolder } from './merge.ts';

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
const together = (commit: string) => putTogether(project, commit, 'Merge lgtm task 1: Filter', 'leave');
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

  expect(await moveMain(project, commit)).toEqual({ state: 'merged', into: 'main' });
  expect(at('main')).toBe(commit);
  expect(read('work.txt')).toBe('work');
  expect(git(project, 'status', '--porcelain')).toBe('');
  expect(git(project, 'log', '-1', '--format=%s')).toBe('Merge lgtm task 1: Filter');
  // Once more after a crash, also when main went on meanwhile.
  await moveMain(project, commit);
  commitOn('main', 'later.txt', 'later');
  const later = at('main');
  await moveMain(project, commit);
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
  await moveMain(project, commit);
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
  expect(await moveMain(project, commit)).toEqual({ state: 'moved', into: 'main' });
  expect(at('main')).toBe(main);
});

test('unsaved work that the merge would overwrite stays, and is named. Other unsaved work does not matter', async () => {
  const { commit } = ready(await together(commitOn('lgtm/task-1', 'page.txt', 'work\n')));
  const main = at('main');
  writeFileSync(join(project, 'page.txt'), 'unsaved\n');
  writeFileSync(join(project, 'notes.txt'), 'my notes');
  expect(await moveMain(project, commit)).toEqual({ state: 'in the way', into: 'main', folder: project.replaceAll('\\', '/'), files: ['page.txt'] });
  expect([at('main'), read('page.txt')]).toEqual([main, 'unsaved\n']);
  git(project, 'checkout', '-q', 'page.txt');
  expect((await moveMain(project, commit)).state).toBe('merged');
  expect([read('page.txt'), read('notes.txt')]).toEqual(['work\n', 'my notes']);
});

test('a file that Git ignores in your folder is never replaced by one with the same name', async () => {
  writeFileSync(join(project, '.gitignore'), 'own.json\n');
  git(project, 'add', '.');
  git(project, 'commit', '-qm', 'ignore');
  writeFileSync(join(project, 'own.json'), 'my own values');
  const work = commitOn('lgtm/task-1', '.gitignore', '');
  commitOn('lgtm/task-1', 'own.json', 'values of the task');
  expect((await mergeTrouble(project, at('lgtm/task-1')))?.unsaved).toEqual(['own.json']);
  expect(await moveMain(project, ready(await together(at('lgtm/task-1'))).commit)).toMatchObject({ state: 'in the way', files: ['own.json'] });
  expect(read('own.json')).toBe('my own values');
  expect(work).not.toBe(at('main'));
});

test('before the yes you can see which unsaved files a merge would overwrite', async () => {
  const work = commitOn('lgtm/task-1', 'page.txt', 'mine\n');
  const folder = project.replaceAll('\\', '/');
  expect(await mergeTrouble(project, work)).toBeNull();

  writeFileSync(join(project, 'page.txt'), 'unsaved\n');
  writeFileSync(join(project, 'notes.txt'), 'my notes');
  expect(await mergeTrouble(project, work)).toEqual({ into: 'main', clash: [], unsaved: ['page.txt'], folder });
  // Nobody has the main branch open, so there is no folder with unsaved work.
  git(project, 'switch', '-q', '-c', 'elsewhere');
  expect(await mergeTrouble(project, work)).toBeNull();
});

test('before the yes you can see whether a merge would clash, and nothing is changed for that', async () => {
  const folder = project.replaceAll('\\', '/');
  const work = commitOn('lgtm/task-1', 'page.txt', 'mine\n');
  const main = commitOn('main', 'page.txt', 'theirs\n');
  git(project, 'reset', '-q', '--hard');
  const before = git(project, 'status', '--porcelain');
  expect(await mergeTrouble(project, work)).toEqual({ into: 'main', clash: ['page.txt'], unsaved: [], folder });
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
  expect(await mergeTrouble(project, git(folder, 'rev-parse', 'HEAD'))).toMatchObject({ unsaved: ['docs'] });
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
  await moveMain(project, commit);
  expect(at('main')).toBe(commit);

  writeFileSync(join(project, 'page.txt'), 'unsaved\n');
  await backToMain(project, 'lgtm/task-1');
  expect(git(project, 'branch', '--show-current')).toBe('lgtm/task-1');
  git(project, 'checkout', '-q', 'page.txt');
  await backToMain(project, 'lgtm/task-9');
  expect(git(project, 'branch', '--show-current')).toBe('lgtm/task-1');
  await backToMain(project, 'lgtm/task-1');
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
  expect(await baseOf(project, start)).toBe(start);
  const main = commitOn('main', 'other.txt', 'other');
  expect(await baseOf(project, start)).toBe(start);
  git(project, 'merge', '-q', '--no-edit', 'main');
  expect(await baseOf(project, start)).toBe(main);
  // Work that went straight onto main must not vanish from the page.
  git(project, 'switch', '-q', 'main');
  expect(await baseOf(project, start)).toBe(start);
});

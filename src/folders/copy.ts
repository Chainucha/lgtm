import { exec, execFile } from 'node:child_process';
import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import type { Place } from '../core/place.ts';
import { findEnvFiles } from './env-files.ts';

const runFile = promisify(execFile);
const runShell = promisify(exec);
const LOTS = 32 * 1024 * 1024;

type Copy = Extract<Place, { kind: 'copy' }>;

const INSTALL: Record<string, string> = {
  'package-lock.json': 'npm ci --prefer-offline --no-audit --no-fund',
  'pnpm-lock.yaml': 'pnpm install --frozen-lockfile --prefer-offline',
  'yarn.lock': 'yarn install --frozen-lockfile --prefer-offline',
  'bun.lock': 'bun install --frozen-lockfile',
};

const git = async (folder: string, ...args: string[]) =>
  (await runFile('git', ['-C', folder, ...args], { maxBuffer: LOTS, windowsHide: true })).stdout.trim();
const gitSays = (folder: string, ...args: string[]) => git(folder, ...args).catch(() => null);

/** The branch that finished work lands on, not the branch the first task happens to be on. */
async function baseBranch(project: string): Promise<string> {
  const remote = await gitSays(project, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD');
  if (remote) return remote;
  for (const name of ['main', 'master']) {
    if ((await gitSays(project, 'rev-parse', '--verify', `refs/heads/${name}`)) !== null) return name;
  }
  return git(project, 'rev-parse', '--abbrev-ref', 'HEAD');
}

export const samePath = (a: string, b: string) => {
  const [x, y] = [resolve(a), resolve(b)];
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
};

/** Whether a path is this folder or lies in it. */
export const isInside = (folder: string, path: string) => !/^\.\.|:/.test(relative(resolve(folder), resolve(path)));

async function isCopy(project: string, folder: string): Promise<boolean> {
  const list = await git(project, 'worktree', 'list', '--porcelain');
  return list.split(/\r?\n/).some((line) => line.startsWith('worktree ') && samePath(line.slice(9), folder));
}

/** The main folder of the project that a folder belongs to, also from inside a copy. */
export async function projectFolderOf(folder: string): Promise<string | null> {
  const shared = await gitSays(folder, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  return shared === null ? null : dirname(shared);
}

/** The copy or main folder around a folder, the main folder of its project, and the branch. Null outside Git. */
export async function gitPlaceOf(folder: string): Promise<{ top: string; project: string; branch: string } | null> {
  const [top, project, branch] = await Promise.all([gitSays(folder, 'rev-parse', '--show-toplevel'), projectFolderOf(folder), gitSays(folder, 'branch', '--show-current')]);
  return top && project ? { top, project, branch: branch ?? '' } : null;
}

/** Can be run again after a crash. It continues with whatever is missing. */
export async function makeCopy(project: string, place: Copy, envFiles: 'leave' | 'copy'): Promise<void> {
  if (!(await isCopy(project, place.folder))) {
    const hasBranch = (await gitSays(project, 'rev-parse', '--verify', `refs/heads/${place.branch}`)) !== null;
    const from = hasBranch ? [place.folder, place.branch] : ['--no-track', '-b', place.branch, place.folder, await baseBranch(project)];
    await git(project, 'worktree', 'add', ...from);
  }

  for (const file of envFiles === 'copy' ? findEnvFiles(project) : []) {
    const target = join(place.folder, relative(project, file));
    if (existsSync(target)) continue;
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(file, target, constants.COPYFILE_EXCL);
  }

  const ready = join(await git(place.folder, 'rev-parse', '--absolute-git-dir'), 'lgtm-ready');
  if (existsSync(ready)) return;
  const locks = (await git(place.folder, 'ls-files', ...Object.keys(INSTALL).flatMap((name) => [name, `**/${name}`]))).split(/\r?\n/);
  for (const lock of new Set(locks.filter(Boolean))) {
    const command = INSTALL[lock.split('/').at(-1)!]!;
    await runShell(command, { cwd: join(place.folder, dirname(lock)), maxBuffer: LOTS, windowsHide: true });
  }
  writeFileSync(ready, '');
}

/**
 * Whether the work of a branch is in the main branch, here or on the server. A squashed merge counts too,
 * because merging the branch once more would change nothing.
 */
export async function mergeStateOf(project: string, branch: string): Promise<{ state: 'merged' | 'waiting'; into: string } | { state: 'no-branch' }> {
  const tip = await gitSays(project, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`);
  if (tip === null) return { state: 'no-branch' };
  const base = await baseBranch(project);
  const here = base.replace(/^origin\//, '');
  for (const into of new Set([here, base])) {
    const files = await gitSays(project, 'rev-parse', '--verify', '--quiet', `${into}^{tree}`);
    if (files !== null && (await gitSays(project, 'merge-tree', '--write-tree', into, tip)) === files) return { state: 'merged', into: here };
  }
  return { state: 'waiting', into: here };
}

/** What would be lost if the copy were deleted. Commits are safe, because the branch stays. */
export async function unsavedWork(project: string, place: Copy): Promise<string[]> {
  const changed = await git(place.folder, 'ls-files', '--modified', '--deleted', '--others', '--exclude-standard');
  const staged = await git(place.folder, 'diff', '--cached', '--name-only');
  const settings = findEnvFiles(place.folder).filter((file) => {
    const original = join(project, relative(place.folder, file));
    return !existsSync(original) || !readFileSync(original).equals(readFileSync(file));
  });
  const files = `${changed}\n${staged}`.split(/\r?\n/).filter(Boolean);
  return [...new Set([...files, ...settings.map((file) => relative(place.folder, file).replaceAll('\\', '/'))])];
}

export async function removeCopy(project: string, place: Copy): Promise<void> {
  if (!(await isCopy(project, place.folder))) return;
  const unsaved = await unsavedWork(project, place);
  if (unsaved.length) throw new Error(`${place.folder} has unsaved work and was kept: ${unsaved.join(', ')}`);
  await git(project, 'worktree', 'remove', place.folder);
}

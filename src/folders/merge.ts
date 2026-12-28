import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { addEnvFiles, git, gitSays, installPackages, isCopy, mainBranch } from './copy.ts';
import { findEnvFiles } from './env-files.ts';

/** `commit` is the main branch with the work in it. No branch points to it yet. */
export type Together =
  | { state: 'nothing'; into: string }
  | { state: 'clash'; into: string; files: string[] }
  | { state: 'ready'; into: string; folder: string; commit: string };

/** `in the way` means unsaved files in the folder that has the main branch open. Nothing was changed then. */
export type Merged = { state: 'merged' | 'moved'; into: string } | { state: 'in the way'; into: string; folder: string; files: string[] };

export const togetherFolder = (project: string) => `${project}.worktrees/test-together`;
export const picturesFolder = (project: string) => `${project}.worktrees/pictures`;

const linesOf = (text: string) => text.split(/\r?\n/).filter(Boolean);
const has = async (project: string, commit: string, older: string) => (await gitSays(project, 'merge-base', '--is-ancestor', older, commit)) !== null;

/** One copy for the whole project, which only lgtm uses. It throws away what is left there from the last time. */
async function emptyCopy(project: string, folder: string, at: string): Promise<string> {
  if (!existsSync(folder) || !(await isCopy(project, folder))) {
    // Forced, because Git still knows the folder when somebody deleted it by hand. It never takes over a folder with files in it.
    await git(project, 'worktree', 'add', '--force', '--detach', folder, at);
    return folder;
  }
  const branch = await git(folder, 'branch', '--show-current');
  if (branch) throw new Error(`${folder} is on the branch ${branch}, so somebody works there. lgtm needs this folder for its own tests`);
  await git(folder, 'reset', '--hard');
  await git(folder, 'clean', '-fd');
  await git(folder, 'checkout', '--detach', at);
  return folder;
}

/** Every .env file that Git does not track. Git also lists links to a file elsewhere and files in every folder, which findEnvFiles leaves out. */
const LOOSE_ENV_FILES = ['ls-files', '--others', '-z', '--', ':(glob,icase)**/.env*', ':(exclude,glob)**/node_modules/**'];
const namesIn = (list: string) => list.split('\0').filter(Boolean);

export async function removeEnvFiles(copy: string): Promise<void> {
  for (const file of namesIn(await git(copy, ...LOOSE_ENV_FILES))) rmSync(join(copy, file));
}

/**
 * Stands for the names and the content of all .env files, so that a change shows without keeping a secret. Null when one can't be read.
 * Git does not look into another repository inside the project, and findEnvFiles does. A folder that is named .env itself is left out.
 */
export async function envVersionOf(folder: string): Promise<string | null> {
  const hash = (content: string | Buffer) => createHash('sha256').update(content).digest('hex');
  try {
    const { stdout, stderr } = await promisify(execFile)('git', ['-C', folder, ...LOOSE_ENV_FILES], { windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
    // Git leaves out what it can't read, says so, and still ends well.
    if (stderr) return null;
    const files = new Set([...namesIn(stdout), ...findEnvFiles(folder).map((file) => relative(folder, file).replaceAll('\\', '/'))]);
    return hash(JSON.stringify([...files].sort().map((file) => [file, hash(readFileSync(join(folder, file)))])));
  } catch {
    return null;
  }
}

/**
 * The copy for pictures, at one commit and without its packages. With `leave`, no .env file is in it that Git does not track.
 * Git ignores such a file, so it would stay from an earlier time, and a hook of the project can put it there too.
 */
export async function picturesCopy(project: string, at: string, envFiles: 'leave' | 'copy'): Promise<string> {
  const folder = await emptyCopy(project, picturesFolder(project), at);
  if (envFiles === 'copy') addEnvFiles(project, folder);
  else await removeEnvFiles(folder);
  return folder;
}

/** Merges a commit into the newest main branch, in a copy of its own. The main branch and your folder stay as they are. */
export async function putTogether(project: string, commit: string, message: string, envFiles: 'leave' | 'copy'): Promise<Together> {
  const into = await mainBranch(project);
  const main = await git(project, 'rev-parse', `refs/heads/${into}`);
  // Merging would change no file, for example because you merged or squashed it yourself.
  if ((await gitSays(project, 'merge-tree', '--write-tree', main, commit)) === (await git(project, 'rev-parse', `${main}^{tree}`))) return { state: 'nothing', into };

  const folder = await emptyCopy(project, togetherFolder(project), main);
  try {
    await git(folder, 'merge', '--no-ff', '-m', message, commit);
  } catch (error) {
    const files = linesOf(await git(folder, 'diff', '--name-only', '--diff-filter=U'));
    await gitSays(folder, 'merge', '--abort');
    if (files.length) return { state: 'clash', into, files };
    throw error;
  }
  if (envFiles === 'copy') addEnvFiles(project, folder);
  await installPackages(folder);
  return { state: 'ready', into, folder, commit: await git(folder, 'rev-parse', 'HEAD') };
}

/** The folder that has a branch open, or null. */
async function folderOn(project: string, branch: string): Promise<string | null> {
  const copies = (await git(project, 'worktree', 'list', '--porcelain')).split(/\r?\n\r?\n/).map(linesOf);
  const folder = copies.find((lines) => lines.includes(`branch refs/heads/${branch}`))?.[0]?.slice('worktree '.length);
  return folder && existsSync(folder) ? folder : null;
}

/** Files in this folder with unsaved work that a move from one commit to another would overwrite. It takes no lock, so it never disturbs your own Git commands. */
async function filesInTheWay(folder: string, from: string, to: string): Promise<string[]> {
  const list = async (...args: string[]) => (await git(folder, '--no-optional-locks', ...args)).split('\0').filter(Boolean);
  const [moved, fresh, changed, added] = await Promise.all([
    list('diff', '--name-only', '--no-renames', '-z', from, to),
    list('diff', '--name-only', '--no-renames', '--diff-filter=A', '-z', from, to),
    list('diff', '--name-only', '--no-renames', '-z', 'HEAD'),
    list('ls-files', '--others', '--exclude-standard', '--full-name', '-z'),
  ]);
  // A file can also stand where the merge needs a folder, or the other way round.
  const within = (one: string, other: string) => one === other || one.startsWith(`${other}/`);
  const unsaved = [...changed, ...added].filter((file) => moved.some((other) => within(file, other) || within(other, file)));
  // A file that Git ignores here has no copy anywhere. On Windows a file that only changes the case of its name is there already.
  const old = new Set(moved.filter((file) => !fresh.includes(file)).map((file) => file.toLowerCase()));
  const ignored = fresh.filter((file) => !old.has(file.toLowerCase()) && existsSync(join(folder, file)));
  return [...new Set([...unsaved, ...ignored])];
}

/**
 * Moves the main branch to the commit that was tested, on this computer only. It answers `moved` when the main branch
 * has other commits by now, because then nobody tested the result. Unsaved work in your folder is never overwritten.
 */
export async function moveMain(project: string, tested: string): Promise<Merged> {
  const into = await mainBranch(project);
  const main = await git(project, 'rev-parse', `refs/heads/${into}`);
  if (await has(project, main, tested)) return { state: 'merged', into };
  if ((await git(project, 'rev-parse', `${tested}^1`)) !== main) return { state: 'moved', into };

  const folder = await folderOn(project, into);
  if (!folder) {
    await git(project, 'update-ref', `refs/heads/${into}`, tested, main);
    return { state: 'merged', into };
  }
  try {
    // Without the flag, Git replaces files that it ignores without a word.
    await git(folder, 'merge', '--ff-only', '--no-overwrite-ignore', tested);
  } catch (error) {
    const files = await filesInTheWay(folder, main, tested);
    if (!files.length) throw error;
    return { state: 'in the way', into, folder, files };
  }
  return { state: 'merged', into };
}

/** After the merge your normal folder goes back to the main branch, unless it has unsaved changes or you went elsewhere. */
export async function backToMain(folder: string, branch: string): Promise<void> {
  const into = await mainBranch(folder);
  if ((await gitSays(folder, 'branch', '--show-current')) !== branch) return;
  if ((await gitSays(folder, 'status', '--porcelain', '--untracked-files=no')) !== '') return;
  await gitSays(folder, 'switch', '--no-overwrite-ignore', into);
}

/** What would stop a merge right now. `folder` has the main branch open, and `unsaved` are its files that the merge would overwrite. */
export type MergeTrouble = { into: string; clash: string[]; unsaved: string[]; folder: string | null };

/** Looks ahead without changing anything. It is only true for this moment, so the merge itself still decides. */
export async function mergeTrouble(project: string, commit: string): Promise<MergeTrouble | null> {
  const into = await mainBranch(project);
  const main = await git(project, 'rev-parse', `refs/heads/${into}`);
  const merged = await git(project, 'merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', main, commit).catch((error: { code?: unknown; stdout?: string }) => {
    // Git ends with 1 when the two clash, and lists the files after the result.
    if (error.code === 1 && error.stdout) return error.stdout;
    throw error;
  });
  const [tree, ...clash] = merged.split('\0').filter(Boolean);
  const folder = await folderOn(project, into);
  const unsaved = folder ? await filesInTheWay(folder, main, tree!) : [];
  return clash.length || unsaved.length ? { into, clash, unsaved, folder } : null;
}

export const tipOf = (project: string, branch: string): Promise<string | null> => gitSays(project, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`);

/** Where a task's own changes start. Once the newest main branch is merged into the task, it is that, so its page doesn't show the work of others. */
export async function baseOf(folder: string, base: string): Promise<string> {
  const [shared, head] = await Promise.all([gitSays(folder, 'merge-base', `refs/heads/${await mainBranch(folder)}`, 'HEAD'), git(folder, 'rev-parse', 'HEAD')]);
  return shared && shared !== head && (await has(folder, shared, base)) ? shared : base;
}

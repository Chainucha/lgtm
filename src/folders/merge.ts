import { existsSync } from 'node:fs';
import { addEnvFiles, git, gitSays, installPackages, isCopy, mainBranch } from './copy.ts';

/** `commit` is the main branch with the work in it. No branch points to it yet. */
export type Together =
  | { state: 'nothing'; into: string }
  | { state: 'clash'; into: string; files: string[] }
  | { state: 'ready'; into: string; folder: string; commit: string };

export type Merged = { state: 'merged' | 'moved'; into: string };

export const togetherFolder = (project: string) => `${project}.worktrees/test-together`;

const linesOf = (text: string) => text.split(/\r?\n/).filter(Boolean);
const has = async (project: string, commit: string, older: string) => (await gitSays(project, 'merge-base', '--is-ancestor', older, commit)) !== null;

/** One copy for the whole project, which only lgtm uses. It throws away what is left there from the last time. */
async function emptyCopy(project: string, at: string): Promise<string> {
  const folder = togetherFolder(project);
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

/** Merges a commit into the newest main branch, in a copy of its own. The main branch and your folder stay as they are. */
export async function putTogether(project: string, commit: string, message: string, envFiles: 'leave' | 'copy'): Promise<Together> {
  const into = await mainBranch(project);
  const main = await git(project, 'rev-parse', `refs/heads/${into}`);
  // Merging would change no file, for example because you merged or squashed it yourself.
  if ((await gitSays(project, 'merge-tree', '--write-tree', main, commit)) === (await git(project, 'rev-parse', `${main}^{tree}`))) return { state: 'nothing', into };

  const folder = await emptyCopy(project, main);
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

/** Git lists the files in the way with a tab in front. */
const filesInTheWay = (error: unknown) => linesOf(String((error as { stderr?: string }).stderr ?? '')).flatMap((line) => (line.startsWith('\t') ? [line.trim()] : []));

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
    await git(folder, 'merge', '--ff-only', tested);
  } catch (error) {
    const files = filesInTheWay(error);
    throw files.length ? new Error(`${folder} has unsaved work in ${files.join(', ')}, and the merge would overwrite it. Commit it or undo it first`) : error;
  }
  return { state: 'merged', into };
}

/** After the merge your normal folder goes back to the main branch, unless it has unsaved changes or you went elsewhere. */
export async function backToMain(folder: string, branch: string): Promise<void> {
  const into = await mainBranch(folder);
  if ((await gitSays(folder, 'branch', '--show-current')) !== branch) return;
  if ((await gitSays(folder, 'status', '--porcelain', '--untracked-files=no')) !== '') return;
  await gitSays(folder, 'switch', into);
}

export const tipOf = (project: string, branch: string): Promise<string | null> => gitSays(project, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`);

/** Where a task's own changes start. Once the newest main branch is merged into the task, it is that, so its page doesn't show the work of others. */
export async function baseOf(folder: string, base: string): Promise<string> {
  const [shared, head] = await Promise.all([gitSays(folder, 'merge-base', `refs/heads/${await mainBranch(folder)}`, 'HEAD'), git(folder, 'rev-parse', 'HEAD')]);
  return shared && shared !== head && (await has(folder, shared, base)) ? shared : base;
}

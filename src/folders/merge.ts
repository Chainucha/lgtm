import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, lstatSync, readdirSync, readFileSync, rmSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { promisify } from 'node:util';
import { isAtOrigin, type Landing, NeedsYou } from '../core/landing.ts';
import type { Place } from '../core/place.ts';
import { addEnvFiles, branchesOf, committedLinks, findCopy, git, gitSays, installPackages, isCopy, linksIn, lookIn, mainBranch, namedFiles, nameIn, pathsTo, removeCopy, sureMain } from './copy.ts';
import { findEnvFiles } from './env-files.ts';
import { type AtOrigin, fetchMain, lastSeen, push, readBranch } from './origin.ts';

/** `into` is the target: the branch that the task merges into. `commit` is that branch with the work in it. No branch points to it yet. */
export type Together =
  | { state: 'nothing'; into: string }
  | { state: 'clash'; into: string; files: string[] }
  | { state: 'ready'; into: string; folder: string; commit: string };

/** `in the way` means unsaved files in the folder that has the target open. Nothing was changed then. */
export type Merged = { state: 'merged' | 'moved'; into: string } | { state: 'in the way'; into: string; folder: string; files: string[] };

export const togetherFolder = (project: string) => `${project}.worktrees/test-together`;
export const picturesFolder = (project: string) => `${project}.worktrees/pictures`;

const linesOf = (text: string) => text.split(/\r?\n/).filter(Boolean);
export const has = async (project: string, commit: string, older: string) => (await gitSays(project, 'merge-base', '--is-ancestor', older, commit)) !== null;

const namesIn = (list: string) => list.split('\0').filter(Boolean);

/**
 * Takes away each link that stands where these commits have a file or a folder. On Windows Git goes through a junction there, and writes and deletes in the folder behind it.
 * Only a program of the project can have made such a link, because nobody else works in this copy. What it leads to stays.
 */
async function clearWay(folder: string, commits: string[], keep: string[] = []): Promise<void> {
  const links = (await linksIn(folder)).filter((link) => !keep.includes(nameIn(folder, link)));
  if (!links.length) return;
  const lists = await Promise.all([git(folder, 'ls-files', '-z'), ...commits.map((commit) => git(folder, 'ls-tree', '-r', '-z', '--name-only', '--full-tree', commit))]);
  const files = new Set(lists.flatMap((list) => namesIn(list.toLowerCase())));
  const folders = new Set([...files].flatMap(pathsTo));
  for (const link of links) {
    const name = nameIn(folder, link).toLowerCase();
    if (folders.has(name) || pathsTo(name).some((one) => files.has(one))) unlinkSync(link);
  }
}

/** One copy for the whole project, which only lgtm uses. It throws away what is left there from the last time. `next` is a commit that it gets after that. */
async function emptyCopy(project: string, folder: string, at: string, next = at): Promise<string> {
  if (!existsSync(folder) || !(await isCopy(project, folder))) {
    // Forced, because Git still knows the folder when somebody deleted it by hand. It never takes over a folder with files in it.
    await git(project, 'worktree', 'add', '--force', '--detach', folder, at);
    return folder;
  }
  const branch = await git(folder, 'branch', '--show-current');
  if (branch) throw new Error(`${folder} is on the branch ${branch}, so somebody works there. lgtm needs this folder for its own tests`);
  await clearWay(folder, ['HEAD', at, next]);
  await git(folder, 'reset', '--hard');
  await git(folder, 'clean', '-fd');
  await git(folder, 'checkout', '--detach', at);
  return folder;
}

/** Every .env file that Git does not track. Git also lists links to a file elsewhere and files in every folder, which findEnvFiles leaves out. */
const LOOSE_ENV_FILES = ['ls-files', '--others', '-z', '--', ':(glob,icase)**/.env*', ':(exclude,glob)**/node_modules/**'];

/** Git lists the files behind a junction too. Those are not in the copy, so there only the link goes. */
export async function removeEnvFiles(copy: string): Promise<void> {
  for (const file of namesIn(await git(copy, ...LOOSE_ENV_FILES))) {
    const link = pathsTo(file).find((path) => lstatSync(join(copy, path), { throwIfNoEntry: false })?.isSymbolicLink());
    if (link) unlinkSync(join(copy, link));
    else rmSync(join(copy, file), { force: true });
  }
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

/** The newest commit of a target. `landsOn` is the commit that must have the work in the end, when that is another one. */
type Tip = { into: string; commit: string; landsOn?: string };

/** A target on this computer. When it is gone only you know why, so lgtm never makes it again. */
export async function branchHere(project: string, into: string): Promise<Tip> {
  const commit = await tipOf(project, into);
  if (!commit) {
    if (into !== (await mainBranch(project))) {
      throw new NeedsYou(`There is no branch ${into} on this computer any more, and this task merges into it. If you deleted or renamed it, bring it back under this name, and then try again. Or abandon this task`);
    }
    throw new NeedsYou(into === 'HEAD' ? 'No branch is open in the project folder, so lgtm can not tell which one is the main branch. Switch to it, and then try again'
      : `There is no branch ${into} on this computer. Create it, for example with "git branch ${into} origin/${into}", and then try again`);
  }
  return { into, commit };
}

/** The newer one of main here and main at origin, or null when each has commits that the other one does not have. */
async function newerOf(project: string, { name, commit }: AtOrigin): Promise<Tip | null> {
  const here = await branchHere(project, name);
  if (await has(project, here.commit, commit)) return { ...here, landsOn: commit };
  return (await has(project, commit, here.commit)) ? { into: `origin/${name}`, commit } : null;
}

/** The target that the work is tested with, as new as it is anywhere that counts for this landing. Only the main branch has another landing than "here". */
export async function newestTarget(project: string, target: string, landing: Landing): Promise<Tip> {
  if (!isAtOrigin(landing)) await refuseUnsafeMove(project, target);
  if (landing.kind === 'here') return branchHere(project, target);
  const origin = await fetchMain(project, target);
  const { name, commit } = origin;
  if (isAtOrigin(landing)) return { into: `origin/${name}`, commit };
  const newer = await newerOf(project, origin);
  if (newer) return newer;
  throw new NeedsYou(`${name} on this computer and ${name} at origin each have commits that the other one does not have. Bring them together first, for example with "git pull" on ${name}, and then try again`);
}

/**
 * The commit that a new task begins with: the newest one of its target. For the main branch that can be the one at origin, and an origin
 * that does not answer stops nothing. When both have own commits, it is the one that this landing merges into.
 */
export async function startOf(project: string, target: string, landing: Landing | null): Promise<string> {
  if (target !== (await sureMain(project))) return (await branchHere(project, target)).commit;
  await readBranch(project, target).catch(() => null);
  const there = (await lastSeen(project, target))?.commit;
  const here = await tipOf(project, target);
  if (!there) return here ?? (await branchHere(project, target)).commit;
  if (!here) return there;
  if (await has(project, here, there)) return here;
  return isAtOrigin(landing) || (await has(project, there, here)) ? there : here;
}

/** What a merge would bring back: commits under the task that its target does not have, newest first. `from` is the last of them. Null when there are none. */
export async function takenOff(project: string, base: string, commit: string, target: string): Promise<{ from: string; commits: string[] } | null> {
  const from = await gitSays(project, 'merge-base', base, commit);
  if (!from || (await has(project, target, from)) || (await hasWork(project, target, commit))) return null;
  return { from, commits: linesOf(await git(project, 'log', '--format=%h %s', from, `^${target}`)) };
}

/** Whether merging would change no file, for example because you merged or squashed it yourself. */
export async function hasWork(project: string, main: string, commit: string): Promise<boolean> {
  return (await has(project, main, commit)) || (await gitSays(project, 'merge-tree', '--write-tree', main, commit)) === (await git(project, 'rev-parse', `${main}^{tree}`));
}

/** Merges a commit into a target, in a copy of its own. The branch and your folder stay as they are. */
export async function putTogether(project: string, commit: string, message: string, envFiles: 'leave' | 'copy', { into, commit: tip, landsOn = tip }: Tip): Promise<Together> {
  if (await hasWork(project, landsOn, commit)) return { state: 'nothing', into };

  const folder = await emptyCopy(project, togetherFolder(project), tip, commit);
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

/** `files` are those that both sides changed in the same lines. Without any, `why` has the words of Git. */
export type Joined = { state: 'joined' } | { state: 'clash'; files: string[]; why: string };

const NO_ENGLISH = { ...process.env, LC_ALL: 'C' };

/**
 * Merges the work of another agent into the branch of the task, in the folder of the task. It can run again after lgtm stopped in the middle.
 * On a clash the folder is as it was before, and nothing is solved here.
 */
export async function joinWork(folder: string, branch: string, tip: string, message: string): Promise<Joined> {
  const open = await git(folder, 'branch', '--show-current');
  if (open !== branch) throw new Error(`${folder} is on ${open ? `the branch ${open}` : 'no branch'}, and not on ${branch}. Open ${branch} there`);
  // Only a merge that lgtm itself began is taken back. Any other can be half of somebody's work on a clash.
  const began = join(await git(folder, 'rev-parse', '--absolute-git-dir'), 'lgtm-joins');
  const isMerging = async () => (await gitSays(folder, 'rev-parse', '--verify', '--quiet', 'MERGE_HEAD')) !== null;
  if (await isMerging()) {
    if (!existsSync(began)) return (await has(folder, 'HEAD', tip)) ? { state: 'joined' } : { state: 'clash', files: [], why: 'A merge in the folder of the task was begun and not finished' };
    await git(folder, 'merge', '--abort');
  }
  rmSync(began, { force: true });
  if (await has(folder, 'HEAD', tip)) return { state: 'joined' };
  await clearWay(folder, [tip], await committedLinks(folder));
  // Here "--no-overwrite-ignore" does nothing. Git only heeds it when a branch moves on without a new commit. And when both sides clash, it writes the other files all the same.
  const inTheWay = await filesInTheWay(folder, 'HEAD', (await mergedTree(folder, 'HEAD', tip)).tree);
  if (inTheWay.length) return { state: 'clash', files: [], why: `These files in the folder of the task are in no commit, and the merge would overwrite them: ${namedFiles(inTheWay)}` };
  writeFileSync(began, tip);
  try {
    await promisify(execFile)('git', ['-C', folder, 'merge', '--no-ff', '-m', message, tip], { windowsHide: true, maxBuffer: 64 * 1024 * 1024, env: NO_ENGLISH });
    return { state: 'joined' };
  } catch (error) {
    const files = namesIn(await git(folder, 'diff', '--name-only', '--diff-filter=U', '-z'));
    if (await isMerging()) await git(folder, 'merge', '--abort');
    const { stderr = '', stdout = '' } = error as { stderr?: string; stdout?: string };
    if (files.length) return { state: 'clash', files, why: `Both change the same lines in ${files.join(', ')}` };
    // Files of the first agent that are in no commit stand in the way. Only who made them can say what should become of them.
    const said = `${stderr}\n${stdout}`.trim();
    if (/would be overwritten by merge|untracked working tree file/i.test(said)) return { state: 'clash', files: [], why: said };
    throw error;
  } finally {
    // When it is still merging, the next try has to know whose merge that is.
    if (!(await isMerging())) rmSync(began, { force: true });
  }
}

/** The names of the files that two commits have different. */
export const filesBetween = async (folder: string, from: string, to: string): Promise<string[]> => namesIn(await git(folder, 'diff', '--name-only', '--no-renames', '-z', from, to));

/** Deletes a branch of lgtm when another one has all of its commits, and says whether it is gone. Nobody may have it open. */
export async function dropBranch(project: string, branch: string, into: string): Promise<boolean> {
  const tip = await tipOf(project, branch);
  if (!tip) return true;
  const other = await tipOf(project, into);
  if (!other || !(await has(project, other, tip)) || (await folderOn(project, branch))) return false;
  await git(project, 'update-ref', '-d', `refs/heads/${branch}`, tip);
  return true;
}

/**
 * Deletes the copy of an agent and then its branch, each only when nothing in it would be lost. It answers why one of them stays, or null when both are gone.
 * It fails when only something of this moment is in the way, such as a program that still has a file open.
 */
export async function endCopy(project: string, place: Extract<Place, { kind: 'copy' }>, into: string): Promise<string | null> {
  const copy = existsSync(place.folder) ? await findCopy(project, place) : null;
  if (copy?.risk) return `The copy was kept. ${copy.risk}`;
  const files = [...(copy?.unsaved ?? []), ...(copy?.own ?? []).map(({ name }) => name)];
  if (files.length) return `${place.folder} was kept, because these files are in no commit: ${namedFiles(files)}. Removing the task deletes the copy, after you saw what is in it`;
  if (existsSync(place.folder)) await removeCopy(project, place);
  return (await dropBranch(project, place.branch, into)) ? null : `The branch ${place.branch} was kept, because ${into} does not have all of its work`;
}

/** Tells whether a ref is this branch. Where Git keeps refs in files without case, a folder can have "feature" open as "Feature". */
async function isRefOf(project: string, branch: string): Promise<(ref: string) => boolean> {
  const own = `refs/heads/${branch}`;
  const anyCase = (await gitSays(project, 'config', '--type=bool', 'core.ignorecase')) === 'true' && (await gitSays(project, 'rev-parse', '--show-ref-format')) !== 'reftable';
  return (ref) => ref === own || (anyCase && ref.toLowerCase() === own.toLowerCase());
}

/** The folder that has a branch open, or null. */
async function folderOn(project: string, branch: string): Promise<string | null> {
  const copies = (await git(project, 'worktree', 'list', '--porcelain')).split(/\r?\n\r?\n/).map(linesOf);
  const isOurs = await isRefOf(project, branch);
  const folder = copies.find((lines) => lines.some((line) => line.startsWith('branch ') && isOurs(line.slice('branch '.length))))?.[0]?.slice('worktree '.length);
  return folder && existsSync(folder) ? folder : null;
}

type Busy = { folder: string; doing: 'rebase' | 'bisect' };

/** The folder that rebases or bisects a branch, or null. It has no branch open then, and "git rebase --abort" puts the branch back on its old commit. */
async function busyWith(project: string, branch: string): Promise<Busy | null> {
  const shared = await git(project, 'rev-parse', '--path-format=absolute', '--git-common-dir');
  const copies = join(shared, 'worktrees');
  const read = (...path: string[]) => {
    try {
      return readFileSync(join(...path), 'utf8').trim();
    } catch {
      return '';
    }
  };
  const all = [
    { own: shared, folder: dirname(shared) },
    ...(existsSync(copies) ? readdirSync(copies) : []).map((name) => ({ own: join(copies, name), folder: dirname(resolve(copies, name, read(copies, name, 'gitdir'))) })),
  ];
  const isOurs = await isRefOf(project, branch);
  for (const { own, folder } of all) {
    if (!existsSync(folder)) continue;
    // A rebase can move other branches along, and it keeps them in lines of their own.
    const rebased = [read(own, 'rebase-merge', 'head-name'), read(own, 'rebase-apply', 'head-name'), ...linesOf(read(own, 'rebase-merge', 'update-refs'))];
    if (rebased.some(isOurs)) return { folder, doing: 'rebase' };
    if (isOurs(`refs/heads/${read(own, 'BISECT_START')}`)) return { folder, doing: 'bisect' };
  }
  return null;
}

const TAKE_BACK = { rebase: 'Finish it, or take it back with "git rebase --abort"', bisect: 'End it with "git bisect reset"' };

/** Nobody may move a branch under a rebase or a bisect. And where "feature" and "Feature" are the same file for Git, moving one of two such branches moves the other one too. */
async function refuseUnsafeMove(project: string, branch: string): Promise<void> {
  const busy = await busyWith(project, branch);
  if (busy) throw new NeedsYou(`${busy.folder} is in the middle of a ${busy.doing} of ${branch}, so lgtm does not move that branch. ${TAKE_BACK[busy.doing]}, and then try again`);
  const isOurs = await isRefOf(project, branch);
  const branches = await branchesOf(project);
  // A commit in a folder that is on "Feature" gives the only branch that spelling, and then there is no second one.
  const twin = branches.includes(branch) && branches.find((other) => other !== branch && isOurs(`refs/heads/${other}`));
  if (twin) throw new NeedsYou(`This project has a branch ${twin} and a branch ${branch}. On this computer Git can move both when lgtm moves one. Run "git pack-refs --all" first, because Git can mix them up otherwise. Then look with "git log" which one has your newest work, give the other one another name, for example with "git branch -m ${twin} ${twin}-2", and try again. The one with your work must be called ${branch}`);
}

/** Files in this folder with unsaved work that a move from one commit to another would overwrite. It takes no lock, so it never disturbs your own Git commands. */
async function filesInTheWay(folder: string, from: string, to: string, onlySilent = false): Promise<string[]> {
  const list = async (...args: string[]) => (await git(folder, '--no-optional-locks', ...args)).split('\0').filter(Boolean);
  const [moved, fresh, raw, changed, added] = await Promise.all([
    list('diff', '--name-only', '--no-renames', '-z', from, to),
    list('diff', '--name-only', '--no-renames', '--diff-filter=A', '-z', from, to),
    list('diff', '--raw', '--no-renames', '-z', from, to),
    list('diff', '--name-only', '--no-renames', '-z', 'HEAD'),
    list('ls-files', '--others', '--exclude-standard', '--full-name', '-z'),
  ]);
  // A file can also stand where the merge needs a folder, or the other way round.
  const within = (one: string, other: string) => one === other || one.startsWith(`${other}/`);
  const unsaved = [...changed, ...added].filter((file) => moved.some((other) => within(file, other) || within(other, file)));
  // A file that Git ignores here has no copy anywhere. On Windows a file that only changes the case of its name is there already.
  const old = new Set(moved.filter((file) => !fresh.includes(file)).map((file) => file.toLowerCase()));
  // Git makes room for a file by itself when all of a folder is in a commit. Git does not list every other file, such as one in a repository inside, so the disk decides.
  const isOnlyOld = async (path: string) => {
    if (!lstatSync(path).isDirectory()) return false;
    const { files, links } = await lookIn(path);
    return [...files, ...links].every((file) => old.has(nameIn(folder, file).toLowerCase()));
  };
  // A repository inside that becomes a file goes away with all that is in it.
  const ignored: string[] = [];
  const becomes = new Set(moved.filter((_, i) => raw[2 * i]!.split(' ')[1] !== '000000').map((file) => file.toLowerCase()));
  const repos = moved.filter((file, i) => raw[2 * i]!.startsWith(':160000 ') && !raw[2 * i]!.startsWith(':160000 160000') && becomes.has(file.toLowerCase()));
  for (const file of repos) {
    const now = lstatSync(join(folder, file), { throwIfNoEntry: false });
    if (now && !(await isOnlyOld(join(folder, file)))) ignored.push(file);
  }
  const isReplaced = (one: string) => old.has(one.toLowerCase()) && !changed.includes(one) && lstatSync(join(folder, one), { throwIfNoEntry: false })?.isDirectory() === false;
  for (const file of fresh) {
    if (pathsTo(file).some(isReplaced)) continue;
    const path = pathsTo(file).find((one) => !old.has(one.toLowerCase()) && existsSync(join(folder, one)) && (one === file || !statSync(join(folder, one)).isDirectory()));
    if (path === undefined) continue;
    // Git itself refuses to write over a plain file.
    if (onlySilent && lstatSync(join(folder, path)).isFile()) continue;
    if (!(await isOnlyOld(join(folder, path)))) ignored.push(path);
  }
  return [...new Set([...(onlySilent ? [] : unsaved), ...ignored])];
}

/** What a merge of these two would give, without changing anything. `clash` has the files that both changed in the same lines. */
async function mergedTree(project: string, ours: string, theirs: string): Promise<{ tree: string; clash: string[] }> {
  const merged = await git(project, 'merge-tree', '--write-tree', '--name-only', '--no-messages', '-z', ours, theirs).catch((error: { code?: unknown; stdout?: string }) => {
    // Git ends with 1 when the two clash, and lists the files after the result.
    if (error.code === 1 && error.stdout) return error.stdout;
    throw error;
  });
  const [tree, ...clash] = namesIn(merged);
  return { tree: tree!, clash };
}

/**
 * Moves the target to the commit that was tested, on this computer only. It answers `moved` when the branch
 * has other commits by now, because then nobody tested the result. Unsaved work in your folder is never overwritten.
 */
export async function moveTarget(project: string, target: string, tested: string): Promise<Merged> {
  const { into, commit: tip } = await branchHere(project, target);
  if (await has(project, tip, tested)) return { state: 'merged', into };
  if ((await git(project, 'rev-parse', `${tested}^1`)) !== tip) return { state: 'moved', into };

  const inTheWay = await forward(project, into, tip, tested);
  return inTheWay ? { state: 'in the way', into, ...inTheWay } : { state: 'merged', into };
}

type InTheWay = { folder: string; files: string[] };

/** Moves a branch on to a later commit. It answers with your unsaved files when they are in the way, and then nothing changed. */
async function forward(project: string, into: string, from: string, to: string): Promise<InTheWay | null> {
  await refuseUnsafeMove(project, into);
  const folder = await folderOn(project, into);
  if (!folder) {
    await git(project, 'update-ref', `refs/heads/${into}`, to, from);
    return null;
  }
  const ref = `refs/heads/${into}`;
  // A merge in a folder that is on "Feature" would give the branch that spelling.
  if ((await git(folder, 'symbolic-ref', 'HEAD')) !== ref) await git(folder, 'symbolic-ref', 'HEAD', ref);
  // Asked before, because Git itself overwrites some of them without a word.
  const silent = await filesInTheWay(folder, from, to, true);
  if (silent.length) return { folder, files: silent };
  try {
    await git(folder, 'merge', '--ff-only', '--no-overwrite-ignore', to);
    return null;
  } catch (error) {
    const files = await filesInTheWay(folder, from, to);
    if (!files.length) throw error;
    return { folder, files };
  }
}

/** Moves the main branch here on to the one at origin. It answers with the reason when yours stays where it is. */
export async function bringMain(project: string, name: string): Promise<string | null> {
  const { commit } = (await lastSeen(project, name))!;
  const here = await gitSays(project, 'rev-parse', '--verify', '--quiet', `refs/heads/${name}`);
  if (!here) return 'there is none';
  if (await has(project, here, commit)) return null;
  if (!(await has(project, commit, here))) return 'it has commits that origin does not have';
  const busy = await busyWith(project, name);
  if (busy) return `${busy.folder} is in the middle of a ${busy.doing} of it`;
  const inTheWay = await forward(project, name, here, commit).catch((error: Error) => error);
  if (inTheWay instanceof Error) return 'Git could not move it';
  return inTheWay && `${inTheWay.folder} has unsaved work in ${inTheWay.files.join(', ')}`;
}

/**
 * Pushes the commit that was tested to the main branch at origin, and then moves main here. It answers `moved` when one of both
 * got other commits, because then nobody tested the result. `kept` says why main here stays behind. It can run again after a crash.
 */
export async function pushMain(project: string, into: string, tested: string, isWanted: () => boolean): Promise<(Merged & { kept?: string }) | { state: 'stopped' }> {
  const origin = await fetchMain(project, into);
  if (!(await has(project, origin.commit, tested))) {
    // Exactly the newest main must be under it. A commit that you took off main since the test would come back otherwise.
    const newest = await newerOf(project, origin);
    if (!newest || (newest.commit !== tested && newest.commit !== (await gitSays(project, 'rev-parse', '--verify', '--quiet', `${tested}^1`)))) return { state: 'moved', into };
    const { commit: here } = await branchHere(project, into);
    await refuseUnsafeMove(project, into);
    // Once it is pushed there is no way back, so what would stop main here is looked at first.
    const folder = await folderOn(project, into);
    const files = folder ? await filesInTheWay(folder, here, tested) : [];
    if (folder && files.length) return { state: 'in the way', into, folder, files };
    if (!isWanted()) return { state: 'stopped' };
    const pushed = await push(project, tested, into, origin.commit);
    if (pushed.state === 'behind') return { state: 'moved', into };
    if (pushed.state === 'refused') throw new NeedsYou(`origin does not take a push to ${into}: ${pushed.why}. Allow it there and try again. For new tasks you can choose a pull request in Settings`);
    await fetchMain(project, into);
  }
  const kept = await bringMain(project, into);
  return { state: 'merged', into, ...(kept !== null && { kept }) };
}

/** After the merge your normal folder goes back to the target, unless it has unsaved changes or you went elsewhere. Only tasks from before every task had a copy work there. */
export async function backToTarget(folder: string, branch: string, target: string): Promise<void> {
  if ((await gitSays(folder, 'branch', '--show-current')) !== branch) return;
  if ((await gitSays(folder, 'status', '--porcelain', '--untracked-files=no')) !== '') return;
  await gitSays(folder, 'switch', '--no-overwrite-ignore', target);
}

/** What would stop a merge right now. `folder` has the target open, and `unsaved` are its files that the merge would overwrite. */
export type MergeTrouble = { into: string; clash: string[]; unsaved: string[]; folder: string | null };

/** The same as `newestTarget`, but from what this computer knows already, because a page can't wait for origin. */
async function knownTarget(project: string, target: string, landing: Landing): Promise<Tip | null> {
  if (landing.kind === 'here') return branchHere(project, target);
  const origin = await lastSeen(project, target);
  const there = origin && { into: `origin/${origin.name}`, commit: origin.commit };
  if (isAtOrigin(landing)) return there;
  const here = await branchHere(project, target);
  return there && !(await has(project, here.commit, there.commit)) ? there : here;
}

/** Commits that origin does not have and that are not of this task, newest first. They go along with the work, because it stands on them. `base` is where the task began, which can be the branch of another task. */
export async function goesAlong(project: string, commit: string, target: string, landing: Landing, base?: string): Promise<string[]> {
  if (landing.kind === 'here') return [];
  const origin = await lastSeen(project, target);
  if (!origin) return [];
  // A project can have its main branch only at origin.
  const here = await gitSays(project, 'rev-parse', '--verify', '--quiet', `refs/heads/${origin.name}`);
  const shared = here && isAtOrigin(landing) ? await gitSays(project, 'merge-base', here, commit) : here;
  const under = [shared, base].filter((one) => !!one) as string[];
  return under.length ? linesOf(await git(project, 'log', '--format=%h %s', ...under, `^${origin.commit}`)) : [];
}

/** Looks ahead without changing anything. It is only true for this moment, so the merge itself still decides. */
export async function mergeTrouble(project: string, commit: string, target: string, landing: Landing): Promise<MergeTrouble | null> {
  const known = await knownTarget(project, target, landing);
  if (!known) return null;
  const { into, commit: tip } = known;
  const { tree, clash } = await mergedTree(project, tip, commit);
  // A pull request merges at origin, so nothing on this computer can be in its way.
  const folder = isAtOrigin(landing) ? null : await folderOn(project, target);
  const unsaved = folder ? await filesInTheWay(folder, (await branchHere(project, target)).commit, tree) : [];
  return clash.length || unsaved.length ? { into, clash, unsaved, folder } : null;
}

export const tipOf = (project: string, branch: string): Promise<string | null> => gitSays(project, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`);

/** Where a task's own changes start. Once the newest target is merged into the task, it is that, so its page doesn't show the work of others. */
export async function baseOf(folder: string, base: string, target: string): Promise<string> {
  const head = await git(folder, 'rev-parse', 'HEAD');
  // After a rebase the task does not stand on its old base any more.
  let newest = (await gitSays(folder, 'merge-base', base, head)) ?? base;
  // The one at origin can be newer than yours.
  for (const ref of [`refs/heads/${target}`, `refs/remotes/origin/${target}`]) {
    const shared = await gitSays(folder, 'merge-base', ref, 'HEAD');
    if (shared && shared !== head && (await has(folder, shared, newest))) newest = shared;
  }
  return newest;
}

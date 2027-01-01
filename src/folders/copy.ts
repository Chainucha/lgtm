import { exec, execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { constants, copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { lstat, readdir, readFile, readlink, realpath, stat, symlink, unlink } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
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

export const git = async (folder: string, ...args: string[]) =>
  (await runFile('git', ['-C', folder, ...args], { maxBuffer: LOTS, windowsHide: true })).stdout.trim();
export const gitSays = (folder: string, ...args: string[]) => git(folder, ...args).catch(() => null);

/** The main branch by its name on this computer, or null when nothing in the project says which one it is. */
export async function sureMain(project: string): Promise<string | null> {
  const remote = await gitSays(project, 'symbolic-ref', '--short', 'refs/remotes/origin/HEAD');
  if (remote) return remote.replace(/^origin\//, '');
  for (const name of ['main', 'master']) {
    if ((await gitSays(project, 'rev-parse', '--verify', `refs/heads/${name}`)) !== null) return name;
  }
  return null;
}

/** When nothing says which one it is, the branch that is open in the project folder counts. */
export const mainBranch = async (project: string): Promise<string> => (await sureMain(project)) ?? git(project, 'rev-parse', '--abbrev-ref', 'HEAD');

/** The branch that a task starts from and merges into. Only this knows what it means when a task names none: it is from before tasks had a target. */
export const targetOf = async (project: string, { target }: { target?: string }): Promise<string> => target ?? mainBranch(project);

/** Every branch on this computer that has a commit, spelled as Git keeps it. On Windows Git also answers to another spelling, and then moves the wrong one. */
export const branchesOf = async (project: string): Promise<string[]> =>
  (await git(project, 'for-each-ref', '--format=%(refname)', 'refs/heads')).split(/\r?\n/).filter(Boolean).map((ref) => ref.slice('refs/heads/'.length));

/** The files of a folder that are in no commit: changed, staged, or new and not ignored. */
export async function uncommittedIn(folder: string): Promise<string[]> {
  // The first line names the branch. Without it the spaces before the first file would be lost.
  const [, ...files] = (await git(folder, '--no-optional-locks', 'status', '--porcelain', '-z', '--branch', '--no-renames', '--untracked-files=all')).split('\0').filter(Boolean);
  return files.map((line) => line.slice(3));
}

export const samePath = (a: string, b: string) => {
  const [x, y] = [resolve(a), resolve(b)];
  return process.platform === 'win32' ? x.toLowerCase() === y.toLowerCase() : x === y;
};

const NAMED = 8;
/** The first files, and how many more there are. */
export const namedFiles = (files: string[]) => `${files.slice(0, NAMED).join(', ')}${files.length > NAMED ? `, and ${files.length - NAMED} more` : ''}`;

/** A path as Git writes it in this folder. */
export const nameIn = (folder: string, path: string) => relative(folder, path).replaceAll('\\', '/');

/** `a/b/c` is in `a` and `a/b`, and it is the last of the three. */
export const pathsTo = (name: string) => name.split('/').map((_, i, parts) => parts.slice(0, i + 1).join('/'));

/** Whether a path is this folder or lies in it. */
export const isInside = (folder: string, path: string) => !/^\.\.|:/.test(relative(resolve(folder), resolve(path)));

export async function isCopy(project: string, folder: string): Promise<boolean> {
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

export function addEnvFiles(project: string, copy: string): void {
  for (const file of findEnvFiles(project)) {
    const target = join(copy, relative(project, file));
    if (existsSync(target)) continue;
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(file, target, constants.COPYFILE_EXCL);
  }
}

/** Does nothing when the packages of these exact lock files are there already. */
export async function installPackages(copy: string): Promise<void> {
  const locks = await git(copy, 'ls-files', '--stage', ...Object.keys(INSTALL).flatMap((name) => [name, `**/${name}`]));
  const ready = join(await git(copy, 'rev-parse', '--absolute-git-dir'), 'lgtm-ready');
  if (existsSync(ready) && readFileSync(ready, 'utf8') === locks) return;
  // An install that is cut off leaves a half folder, so it must not count as ready.
  rmSync(ready, { force: true });
  const files = locks.split(/\r?\n/).flatMap((line) => line.split('\t')[1] ?? []);
  for (const lock of new Set(files)) {
    const command = INSTALL[lock.split('/').at(-1)!]!;
    const cwd = join(copy, dirname(lock));
    // A hook of the project can link the packages of your folder into a copy. An install begins by emptying that folder, also through a link.
    // One that is in a commit belongs to the project. It stays when it leads to nothing outside, and when this install would not begin with it.
    const committed = await committedLinks(copy);
    for (const link of await linksIn(cwd)) {
      if (basename(link) !== 'node_modules') continue;
      if (link === join(cwd, 'node_modules') || !committed.includes(nameIn(copy, link)) || !(await staysInside(copy, link))) await unlink(link);
    }
    await runShell(command, { cwd, maxBuffer: LOTS, windowsHide: true }).catch((error: Error) => {
      throw new Error(`The packages of ${lock} could not be installed. ${error.message}`);
    });
  }
  writeFileSync(ready, locks);
}

/** Can be run again after a crash. It continues with whatever is missing, and asks for the commit to start from only when there is no branch yet. */
export async function makeCopy(project: string, place: Copy, envFiles: 'leave' | 'copy', startOf: () => Promise<string>): Promise<void> {
  if (!(await isCopy(project, place.folder))) {
    const hasBranch = (await gitSays(project, 'rev-parse', '--verify', `refs/heads/${place.branch}`)) !== null;
    const from = hasBranch ? [place.folder, place.branch] : ['--no-track', '-b', place.branch, place.folder, await startOf()];
    await git(project, 'worktree', 'add', ...from);
  }

  if (envFiles === 'copy') addEnvFiles(project, place.folder);
  await installPackages(place.folder);
}

/**
 * Whether the work of a branch is in its target, here or on the server. A squashed merge counts too,
 * because merging the branch once more would change nothing. `no-branch` means that the task's branch is gone, so nothing waits for a merge.
 * `no-target` means that the target is gone and no other branch has the work, apart from those of tasks.
 */
export async function mergeStateOf(project: string, branch: string, target: string): Promise<{ state: 'merged' | 'waiting' | 'no-target'; into: string } | { state: 'no-branch' }> {
  const tip = await gitSays(project, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`);
  if (tip === null) return { state: 'no-branch' };
  const stateIn = async (name: string): Promise<'merged' | 'waiting' | null> => {
    let isThere = false;
    for (const ref of [`refs/heads/${name}`, `refs/remotes/origin/${name}`]) {
      const files = await gitSays(project, 'rev-parse', '--verify', '--quiet', `${ref}^{tree}`);
      if (files === null) continue;
      isThere = true;
      if ((await gitSays(project, 'merge-tree', '--write-tree', ref, tip)) === files) return 'merged';
    }
    return isThere ? 'waiting' : null;
  };
  const state = await stateIn(target);
  if (state) return { state, into: target };
  // Often a branch is deleted because it was merged, and the work went along.
  const having = (await git(project, 'for-each-ref', '--format=%(refname)', '--contains', tip, 'refs/heads', 'refs/remotes')).split(/\r?\n/).filter(Boolean);
  const other = having.map((ref) => ref.replace(/^refs\/(heads|remotes)\//, '')).find((name) => !/(^|\/)lgtm\/task-\d+(?:-\d+)?$/i.test(name));
  if (other) return { state: 'merged', into: other };
  const main = await sureMain(project);
  return main && (await stateIn(main)) === 'merged' ? { state: 'merged', into: main } : { state: 'no-target', into: target };
}

/** Whether a folder really stands where its path says. A disk that is mounted in a folder looks like a folder, and leads elsewhere. */
const isHere = async (folder: string, name: string) => samePath(await realpath(join(folder, name)), join(await realpath(folder), name));

type Inside = { files: string[]; links: string[] };
/** All files and links in a folder. Of a folder with one of these names it gives only the Git repositories in it. It goes through no link, and on Windows a junction is one too. */
export async function lookIn(folder: string, leaveOut: string[] = [], found: Inside = { files: [], links: [] }, isLeftOut = false): Promise<Inside> {
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name);
    // Windows also calls a file a link that only waits in a cloud, so what it really is decides.
    const seen = entry.isSymbolicLink() ? await lstat(path) : entry;
    if (seen.isSymbolicLink() || (seen !== entry && seen.isDirectory() && !(await isHere(folder, entry.name)))) found.links.push(path);
    else if (seen.isDirectory()) await lookIn(path, leaveOut, found, entry.name !== '.git' && (isLeftOut || leaveOut.includes(entry.name)));
    else if (!isLeftOut) found.files.push(path);
  }
  return found;
}
export const linksIn = async (folder: string): Promise<string[]> => (await lookIn(folder)).links;

/** Also when it leads nowhere, because then there is nothing to lose behind it. */
async function staysInside(folder: string, link: string): Promise<boolean> {
  const real = await realpath(link).catch(() => null);
  return real === null || isInside(await realpath(folder), real);
}

const LINK_MODE = '120000';
export const committedLinks = async (folder: string): Promise<string[]> =>
  (await git(folder, 'ls-files', '--stage', '-z')).split('\0').filter((line) => line.startsWith(LINK_MODE)).map((line) => line.slice(line.indexOf('\t') + 1));

/**
 * Git on Windows goes through a junction when it deletes a copy, and empties the folder behind it. So each link goes first, and never what it leads to.
 * A link that is in a commit stays for Git. Git knows that one, deletes only the link, and would not delete a copy where it is missing.
 */
type Gone = { link: string; target: string; isFolder: boolean };
async function takeLinksAway(folder: string): Promise<Gone[]> {
  if ((await lstat(folder)).isSymbolicLink()) throw new Error(`${folder} is a link to another place and was kept. lgtm deletes nothing through a link`);
  const committed = await committedLinks(folder);
  const links = (await linksIn(folder)).filter((link) => !committed.includes(nameIn(folder, link)));
  const gone: Gone[] = [];
  for (const link of links) {
    try {
      const one = { link, target: await readlink(link), isFolder: (await stat(link).catch(() => null))?.isDirectory() ?? true };
      // Never deletes a real folder, also not an empty one.
      await unlink(link);
      gone.push(one);
    } catch (error) {
      throw new Error(`${folder} was kept, because the link ${nameIn(folder, link)} in it can't be taken away, and Git could delete what it leads to. ${(error as Error).message}${await putBack(gone)}`);
    }
  }
  return gone;
}
/** Says what could not be put back. */
async function putBack(gone: Gone[]): Promise<string> {
  let lost = 0;
  // A junction needs no rights on Windows, but only a link with a whole path can be one.
  for (const { link, target, isFolder } of gone) await symlink(target, link, !isFolder ? 'file' : isAbsolute(target) ? 'junction' : 'dir').catch(() => void lost++);
  return linksGone(lost);
}
const linksGone = (many: number) => (many ? `. Nothing behind a link was deleted, but ${many === 1 ? 'one link' : `${many} links`} in the folder ${many === 1 ? 'is' : 'are'} gone, so install the packages again before you use it` : '');

/** What Git keeps in the own folder of a copy while something is half done there. */
const HALF_DONE: [file: string, what: string, back: string][] = [
  ['rebase-merge', 'rebase', 'git rebase --abort'],
  ['rebase-apply', 'rebase', 'git rebase --abort'],
  ['MERGE_HEAD', 'merge', 'git merge --abort'],
  ['CHERRY_PICK_HEAD', 'cherry-pick', 'git cherry-pick --abort'],
  ['REVERT_HEAD', 'revert', 'git revert --abort'],
  ['BISECT_LOG', 'bisect', 'git bisect reset'],
];

/** Why the copy can't go although all work in it is in commits, or null. Only the commits of a branch stay. */
async function commitsAtRisk(folder: string): Promise<string | null> {
  const own = await git(folder, 'rev-parse', '--absolute-git-dir');
  const open = HALF_DONE.find(([file]) => existsSync(join(own, file)));
  if (open) return `${folder} is in the middle of a ${open[1]}. Finish it there, or take it back with "${open[2]}"`;
  const modules = join(own, 'modules');
  if (existsSync(modules) && (await readdir(modules)).length) return `${folder} has submodules, and Git deletes no copy with submodules`;
  if (await gitSays(folder, 'for-each-ref', '--count=1', '--contains', 'HEAD', 'refs/heads')) return null;
  return `${folder} has commits that are on no branch. Keep them with "git branch new-name" there`;
}

/**
 * What a tool of the project makes again, so nobody misses it. Anything else that Git ignores can be somebody's work, such as a database.
 * A name that is not here only means that lgtm asks about one file more.
 */
const MADE_AGAIN = {
  folders: ['node_modules', 'dist', 'build', '.next', 'coverage', '.cache', '.turbo', '.vite', '.parcel-cache', '__pycache__', '.pytest_cache', '.mypy_cache', '.ruff_cache', '.tox', '.venv', 'venv', '.gradle', '.svelte-kit', '.nuxt'],
  files: /\.(log|tsbuildinfo)$|(^|\/)\.eslintcache$/i,
};
/** A larger file is not compared, and counts as another one. */
const MOST_COMPARED = 200 * 1024 * 1024;

/** Whether the project folder has the same file with the same content, and keeps it when the copy goes. */
async function isInProject(project: string, copy: string, name: string): Promise<boolean> {
  const [own, other] = [join(copy, name), join(project, name)];
  const [mine, theirs] = [await stat(own), await stat(other).catch(() => null)];
  if (!theirs?.isFile() || mine.size !== theirs.size || mine.size > MOST_COMPARED) return false;
  // A link in the project folder can lead into this copy, and then both are one file.
  if (isInside(await realpath(copy), await realpath(other))) return false;
  return (await readFile(own)).equals(await readFile(other));
}

/**
 * A file that Git ignores and that only the copy has. With `files` it stands for that many of them in one folder, and its name ends with a slash.
 * `largest` names a few of them. `mark` changes with each name, each size and each time of a change.
 */
export type OwnFile = { name: string; bytes: number; files?: number; largest?: string[]; mark?: string };
const LARGEST = 3;
/** The end of a name that stands for a whole repository inside the copy. Its commits are nowhere else. */
const REPOSITORY = /^(.*?(?:^|\/)\.git\/)./;
/** Nobody reads a longer list of one folder, and a tool can write thousands of files there. */
const MOST_OF_A_FOLDER = 20;

function asOne(folder: string, all: OwnFile[]): OwnFile {
  const sorted = all.toSorted((a, b) => b.bytes - a.bytes || (a.name < b.name ? -1 : 1));
  const inside = (name: string) => (folder === './' ? name : name.slice(folder.length));
  return {
    name: folder, bytes: all.reduce((sum, { bytes }) => sum + bytes, 0), files: all.length,
    largest: sorted.slice(0, LARGEST).map(({ name }) => inside(name)),
    mark: createHash('sha256').update(sorted.map(({ name, bytes, mark }) => `${bytes} ${mark} ${name}`).join('\0')).digest('hex'),
  };
}

/** Folders with many files become one line. `known` are the files of the copy that are no secret to Git. */
function inFolders(own: OwnFile[], known: Set<string>, asKey: (name: string) => string): OwnFile[] {
  const shared = new Set([...known].flatMap((name) => pathsTo(name).slice(0, -1)));
  const folderOf = (name: string) => {
    const repository = REPOSITORY.exec(name)?.[1];
    if (repository) return repository;
    const folders = pathsTo(name).slice(0, -1);
    // The whole folder when Git knows nothing in it, otherwise only the one where the file is.
    return `${folders.find((folder) => !shared.has(asKey(folder))) ?? folders.at(-1) ?? '.'}/`;
  };
  return [...Map.groupBy(own, ({ name }) => folderOf(name))].flatMap(([name, all]) =>
    (all.length > MOST_OF_A_FOLDER || REPOSITORY.test(all[0]!.name) ? [asOne(name, all)] : all));
}
/** A copy, and what would be lost with it. With a `risk` or `unsaved` files it is never deleted. `risk` says why commits would be lost. */
export type FoundCopy = { folder: string; risk: string | null; unsaved: string[]; own: OwnFile[] };

async function filesAtRisk(project: string, { folder }: Copy): Promise<Pick<FoundCopy, 'unsaved' | 'own'>> {
  const list = async (...args: string[]) => (await git(folder, ...args)).split('\0').filter(Boolean);
  const changed = await list('ls-files', '-z', '--modified', '--deleted', '--others', '--exclude-standard');
  const staged = await list('diff', '--cached', '--name-only', '-z');
  const settings = [];
  for (const name of findEnvFiles(folder).map((file) => nameIn(folder, file))) if (!(await isInProject(project, folder, name))) settings.push(name);
  const { files, links } = await lookIn(folder, MADE_AGAIN.folders);
  const linked = new Set(links.map((link) => nameIn(folder, link)));
  // Git also lists what is behind a junction. That is not in the copy, and only the link is.
  const inCopy = (name: string) => {
    const link = pathsTo(name).find((path) => linked.has(path));
    return link ? `${link} (a link)` : name;
  };
  const unsaved = [...new Set([...changed.map(inCopy), ...staged, ...settings])];

  const asKey = (name: string) => (process.platform === 'win32' ? name.toLowerCase() : name);
  const known = new Set(['.git', ...unsaved, ...(await list('ls-files', '-z'))].map(asKey));
  const own: OwnFile[] = [];
  for (const file of files) {
    const name = nameIn(folder, file);
    if (known.has(asKey(name)) || MADE_AGAIN.files.test(name) || (await isInProject(project, folder, name))) continue;
    const { size, mtimeMs } = await stat(file);
    own.push({ name, bytes: size, mark: String(mtimeMs) });
  }
  return { unsaved, own: inFolders(own, known, asKey) };
}

/** What makes Git refuse to delete a copy. Asked before anything in it is taken away. */
async function gitKeeps(folder: string): Promise<string | null> {
  const own = await git(folder, 'rev-parse', '--absolute-git-dir');
  if (existsSync(join(own, 'locked'))) return `It is locked. Unlock it with "git worktree unlock ${folder}"`;
  // The branch comes first, so that the space before the first file stays.
  const changed = (await git(folder, 'status', '--porcelain', '--branch', '-z')).split('\0').slice(1).filter(Boolean).map((line) => line.slice(3));
  return changed.length ? `It has unsaved work: ${namedFiles(changed)}` : null;
}

/** Null when `removeCopy` would delete nothing. */
export async function findCopy(project: string, place: Copy): Promise<FoundCopy | null> {
  if (!(await isCopy(project, place.folder))) return null;
  return { folder: place.folder, risk: await commitsAtRisk(place.folder), ...(await filesAtRisk(project, place)) };
}

const leftOver = (folder: string) => `Git deleted only a part of ${folder}, and the rest is no copy of the project any more. Close the programs that use it, and delete that folder yourself`;

/** `agreed` are the files of its own that you saw and that may go. */
export async function removeCopy(project: string, place: Copy, agreed: OwnFile[] = []): Promise<void> {
  const copy = await findCopy(project, place);
  if (!copy && existsSync(place.folder)) throw new Error(leftOver(place.folder));
  if (!copy) return;
  const { risk, unsaved, own } = copy;
  if (risk) throw new Error(`The copy was kept. ${risk}`);
  if (unsaved.length) throw new Error(`${place.folder} has unsaved work and was kept: ${namedFiles(unsaved)}`);
  const more = own.filter(({ name, bytes, mark }) => !agreed.some((one) => one.name === name && one.bytes === bytes && one.mark === mark)).map(({ name }) => name);
  if (more.length) {
    const [them, are] = more.length === 1 ? ['it', 'is'] : ['them', 'are'];
    throw new Error(`${place.folder} was kept, because only this copy has ${namedFiles(more)}. Git ignores ${them}, so ${them === 'it' ? 'it' : 'they'} ${are} in no commit. Only the user can delete ${them}, with "Remove this task" on the page of the task`);
  }
  const kept = await gitKeeps(place.folder);
  if (kept) throw new Error(`${place.folder} was kept. ${kept}`);
  const links = await takeLinksAway(place.folder);
  try {
    await git(project, 'worktree', 'remove', place.folder);
  } catch (error) {
    // Git forgets a copy before all of it is gone, for example when a program still uses a file in it.
    if (!(await isCopy(project, place.folder))) throw new Error(leftOver(place.folder));
    throw new Error(`${(error as Error).message.trim()}${await putBack(links)}`);
  }
}

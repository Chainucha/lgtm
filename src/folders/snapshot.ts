import { execFile } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { type FileChange, readPatch } from '../core/changes.ts';

const run = promisify(execFile);
const LOTS = 64 * 1024 * 1024;

async function git(folder: string, args: string[], env?: NodeJS.ProcessEnv): Promise<string> {
  const { stdout } = await run('git', ['-C', folder, ...args], { windowsHide: true, maxBuffer: LOTS, ...(env && { env: { ...process.env, ...env } }) });
  return stdout.trimEnd();
}

/**
 * Lets Git look at the folder as it is now, with new files and changes that are not committed yet.
 * It gets a throwaway index and object folder, so nothing is written into the project.
 */
async function asItIsNow<T>(folder: string, work: (git: (...args: string[]) => Promise<string>) => Promise<T>): Promise<T> {
  const [own, shared] = (await git(folder, ['rev-parse', '--path-format=absolute', '--absolute-git-dir', '--git-common-dir'])).split(/\r?\n/);
  const temp = mkdtempSync(join(tmpdir(), 'lgtm-snapshot-'));
  try {
    const index = join(temp, 'index');
    const objects = join(temp, 'objects');
    mkdirSync(objects);
    if (existsSync(join(own!, 'index'))) copyFileSync(join(own!, 'index'), index);
    const env = { GIT_INDEX_FILE: index, GIT_OBJECT_DIRECTORY: objects, GIT_ALTERNATE_OBJECT_DIRECTORIES: join(shared!, 'objects') };
    await git(folder, ['add', '--all'], env);
    return await work((...args) => git(folder, args, env));
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

/** Names the exact content of a folder. Committing the changes gives the same name. */
export const versionOf = (folder: string): Promise<string> => asItIsNow(folder, (snapshot) => snapshot('write-tree'));

export const commitOf = (folder: string): Promise<string> => git(folder, ['rev-parse', 'HEAD']);

/** The content of a commit and of the ones before it, newest first, under the names that versionOf gives. */
export const versionsUpTo = async (folder: string, commit: string, most = 200): Promise<string[]> =>
  (await git(folder, ['log', '--format=%T', `--max-count=${most}`, commit])).split(/\r?\n/);

const DIFF = ['-c', 'core.quotepath=off', 'diff', '--no-color', '--no-ext-diff', '--no-renames'];

/** What a commit holds that an earlier one does not, whatever the folder shows now. */
export const changesBetween = async (folder: string, from: string, to: string): Promise<FileChange[]> => readPatch(await git(folder, [...DIFF, from, to]));

/** Everything that is different from a commit. */
export function changesSince(folder: string, commit: string): Promise<{ version: string; files: FileChange[] }> {
  return asItIsNow(folder, async (snapshot) => ({
    version: await snapshot('write-tree'),
    files: readPatch(await snapshot(...DIFF, '--cached', commit)),
  }));
}

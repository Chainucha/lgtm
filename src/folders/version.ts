import { execFile } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/**
 * Names the exact content of a folder, with changes that are not committed yet. Committing them gives the same name.
 * Git gets a throwaway index and object folder, so nothing is written into the project.
 */
export async function versionOf(folder: string): Promise<string> {
  const git = async (args: string[], env?: NodeJS.ProcessEnv) =>
    (await run('git', ['-C', folder, ...args], { windowsHide: true, maxBuffer: 32 * 1024 * 1024, ...(env && { env: { ...process.env, ...env } }) })).stdout.trim();
  const [own, shared] = (await git(['rev-parse', '--path-format=absolute', '--absolute-git-dir', '--git-common-dir'])).split(/\r?\n/);
  const temp = mkdtempSync(join(tmpdir(), 'lgtm-version-'));
  try {
    const index = join(temp, 'index');
    const objects = join(temp, 'objects');
    mkdirSync(objects);
    if (existsSync(join(own!, 'index'))) copyFileSync(join(own!, 'index'), index);
    const env = { GIT_INDEX_FILE: index, GIT_OBJECT_DIRECTORY: objects, GIT_ALTERNATE_OBJECT_DIRECTORIES: join(shared!, 'objects') };
    await git(['add', '--all'], env);
    return await git(['write-tree'], env);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}

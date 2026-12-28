import { createHash } from 'node:crypto';
import { globSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const SKIPPED_FOLDERS = ['node_modules', '.git', 'dist', 'build', '.next'];
const EXAMPLE = /\.(example|sample|template)$/;

export function findEnvFiles(folder: string): string[] {
  return globSync('**/.env*', {
    cwd: folder,
    withFileTypes: true,
    exclude: (entry) => SKIPPED_FOLDERS.includes(entry.name),
  })
    .filter((entry) => entry.isFile() && !EXAMPLE.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
}

/** Stands for the names and the content of all .env files, so that a change shows without keeping a secret. Null when one can't be read. */
export function envVersionOf(folder: string): string | null {
  try {
    const all = findEnvFiles(folder).map((file) => [relative(folder, file).replaceAll('\\', '/'), createHash('sha256').update(readFileSync(file)).digest('hex')]);
    return createHash('sha256').update(JSON.stringify(all.sort())).digest('hex');
  } catch {
    return null;
  }
}

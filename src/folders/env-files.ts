import { existsSync, globSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { isDeepStrictEqual } from 'node:util';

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

/** Whether two folders have the same .env files with the same content. False when one of them can't be read. */
export function sameEnvFiles(one: string, other: string): boolean {
  const read = (folder: string) => findEnvFiles(folder).map((file) => [relative(folder, file), readFileSync(file, 'base64')]).sort();
  try {
    return existsSync(one) && existsSync(other) && isDeepStrictEqual(read(one), read(other));
  } catch {
    return false;
  }
}

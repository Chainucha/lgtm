import { globSync } from 'node:fs';
import { join } from 'node:path';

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

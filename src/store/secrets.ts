import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseEnv } from 'node:util';

const SKIPPED_FOLDERS = ['node_modules', '.git', 'dist', 'build', '.next'];
const EXAMPLE = /\.(example|sample|template)$/;
const SHORTEST = 4;
const PLAIN_WORDS = new Set(['true', 'false', 'null', 'none']);

export function findEnvFiles(folder: string): string[] {
  return globSync('**/.env*', {
    cwd: folder,
    withFileTypes: true,
    exclude: (entry) => SKIPPED_FOLDERS.includes(entry.name),
  })
    .filter((entry) => entry.isFile() && !EXAMPLE.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
}

/** Values found in the files, longest first, so a value inside a longer one can't leave a piece behind. */
export function readSecrets(files: string[]): string[] {
  const values = files.flatMap((file) => {
    try {
      return Object.values(parseEnv(readFileSync(file, 'utf8')));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  });
  const lines = values.flatMap((value) => [value!, ...value!.split(/\r?\n/)]).map((value) => value.trim());
  return [...new Set(lines)]
    .filter((value) => value.length >= SHORTEST && !PLAIN_WORDS.has(value.toLowerCase()))
    .sort((a, b) => b.length - a.length);
}

export const blankOut = (text: string, secrets: string[]) =>
  secrets.reduce((rest, secret) => rest.replaceAll(secret, '[hidden]'), text);

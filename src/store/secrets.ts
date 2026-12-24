import { readFileSync } from 'node:fs';
import { parseEnv } from 'node:util';

const SHORTEST = 4;
// Common settings that are no secret. Hiding them would only spoil the text, for example every "postgres" in a plan.
const PLAIN_WORDS = new Set(['true', 'false', 'null', 'none', 'postgres', 'mysql', 'root', 'admin', 'localhost', 'development', 'production', 'test', 'console']);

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

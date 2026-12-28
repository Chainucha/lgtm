import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { sameEnvFiles } from './env-files.ts';

const folderWith = (files: Record<string, string>) => {
  const folder = mkdtempSync(join(tmpdir(), 'lgtm-env-'));
  mkdirSync(join(folder, 'web'));
  for (const [file, text] of Object.entries(files)) writeFileSync(join(folder, file), text);
  return folder;
};

test('two folders have the same .env files only with the same names and content', () => {
  const one = folderWith({ '.env': 'A=1', 'web/.env.local': 'B=2', '.env.example': 'x' });
  expect(sameEnvFiles(one, folderWith({ '.env': 'A=1', 'web/.env.local': 'B=2' }))).toBe(true);
  expect(sameEnvFiles(one, folderWith({ '.env': 'A=2', 'web/.env.local': 'B=2' }))).toBe(false);
  expect(sameEnvFiles(one, folderWith({ '.env': 'A=1' }))).toBe(false);
  expect(sameEnvFiles(folderWith({}), folderWith({}))).toBe(true);
  expect(sameEnvFiles(one, join(one, 'gone'))).toBe(false);
});

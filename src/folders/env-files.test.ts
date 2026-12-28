import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { envVersionOf } from './env-files.ts';

const folderWith = (files: Record<string, string>) => {
  const folder = mkdtempSync(join(tmpdir(), 'lgtm-env-'));
  mkdirSync(join(folder, 'web'));
  for (const [file, text] of Object.entries(files)) writeFileSync(join(folder, file), text);
  return folder;
};

test('the version of the .env files changes with a name or a value, and not with an example', () => {
  const files = { '.env': 'A=1', 'web/.env.local': 'B=2' };
  const version = envVersionOf(folderWith(files));
  expect(version).toMatch(/^[0-9a-f]{64}$/);
  expect(envVersionOf(folderWith({ ...files, '.env.example': 'x' }))).toBe(version);
  expect(envVersionOf(folderWith({ ...files, '.env': 'A=2' }))).not.toBe(version);
  expect(envVersionOf(folderWith({ '.env': 'A=1' }))).not.toBe(version);
  expect(envVersionOf(folderWith({}))).not.toBe(version);
});

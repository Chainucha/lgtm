import { execFileSync } from 'node:child_process';
import { linkSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test } from 'vitest';
import { envVersionOf } from './merge.ts';

const folderWith = (files: Record<string, string>) => {
  const folder = mkdtempSync(join(tmpdir(), 'lgtm-env-'));
  execFileSync('git', ['init', '-q', folder]);
  writeFileSync(join(folder, '.gitignore'), '.env*\ndist\nbuild\nnode_modules\n');
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), text);
  }
  return folder;
};

test('the version of the .env files changes with a name or a value, and with nothing else', async () => {
  const files = { '.env': 'A=1', 'web/.env.local': 'B=2' };
  const version = await envVersionOf(folderWith(files));
  expect(version).toMatch(/^[0-9a-f]{64}$/);
  expect(await envVersionOf(folderWith({ ...files, 'a.txt': 'x', 'node_modules/one/.env': 'x' }))).toBe(version);
  expect(await envVersionOf(folderWith({ ...files, '.env': 'A=2' }))).not.toBe(version);
  expect(await envVersionOf(folderWith({ '.env': 'A=1' }))).not.toBe(version);
  expect(await envVersionOf(folderWith({ '.env': 'A=1', '.env.local': 'B=2' }))).not.toBe(version);
});

test.each(['.docker/.env', 'packages/build/.env', 'dist/.env'])('a value in %s counts too', async (file) => {
  expect(await envVersionOf(folderWith({ [file]: 'A=1' }))).not.toBe(await envVersionOf(folderWith({ [file]: 'A=2' })));
});

test('a link to a file elsewhere counts by what is in that file', async () => {
  const shared = join(mkdtempSync(join(tmpdir(), 'lgtm-shared-')), 'keys');
  writeFileSync(shared, 'A=1');
  const folder = folderWith({});
  try {
    symlinkSync(shared, join(folder, '.env'));
  } catch {
    // Windows lets not everyone make such a link. This one is read in the same way.
    linkSync(shared, join(folder, '.env'));
  }
  const before = await envVersionOf(folder);
  writeFileSync(shared, 'A=2');
  expect(await envVersionOf(folder)).not.toBe(before);
});

test('a value in another repository inside the project counts too', async () => {
  const versions = await Promise.all(['A=1', 'A=2'].map((text) => {
    const folder = folderWith({ 'nested/.env': text });
    execFileSync('git', ['init', '-q', join(folder, 'nested')]);
    return envVersionOf(folder);
  }));
  expect(versions[0]).toMatch(/^[0-9a-f]{64}$/);
  expect(versions[0]).not.toBe(versions[1]);
});

test('there is no version for a folder that nobody can read', async () => {
  expect(await envVersionOf(join(tmpdir(), 'lgtm-not-there'))).toBeNull();
});

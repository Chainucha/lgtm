import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { changesBetween, changesSince, commitOf } from './snapshot.ts';

test('what a commit holds stays the same when the folder goes to another branch', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'lgtm-between-'));
  const git = (...args: string[]) => execFileSync('git', ['-C', folder, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { stdio: 'pipe' });
  const commit = async (text: string) => {
    writeFileSync(join(folder, 'a.sql'), text);
    git('add', '.');
    git('commit', '-qm', text.trim());
    return commitOf(folder);
  };
  git('init', '-q', '-b', 'main');
  const base = await commit('one\n');
  git('switch', '-qc', 'task');
  const tip = await commit('two\n');
  git('switch', '-q', 'main');

  expect((await changesSince(folder, base)).files).toEqual([]);
  expect(await changesBetween(folder, base, tip)).toMatchObject([{ path: 'a.sql', added: 1, removed: 1 }]);
});

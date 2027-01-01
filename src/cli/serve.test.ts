import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { buildPage } from './serve.ts';

/** A folder of lgtm whose Vite is this program. */
function withVite(program: string): string {
  const root = mkdtempSync(join(tmpdir(), 'lgtm-serve-'));
  const bin = join(root, 'node_modules/vite/bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'vite.js'), program);
  return root;
}

test('a build that fails or does not end stops the start', async () => {
  expect(await buildPage(withVite(''))).toBe(null);
  expect(await buildPage(withVite('process.exit(3)'))).toBe('Its page could not be built.');
  expect(await buildPage(withVite('setInterval(() => {}, 1000)'), 500)).toBe('The build of its page was ended, as lgtm does after 5 minutes.');
});

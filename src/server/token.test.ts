import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { loadToken } from './token.ts';

test('the token is made once and kept across restarts', () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'lgtm-home-')), '.lgtm');
  const first = loadToken(dir);
  expect(first).toMatch(/^[\w-]{43}$/);
  expect(loadToken(dir)).toBe(first);
});

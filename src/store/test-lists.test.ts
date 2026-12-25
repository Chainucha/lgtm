import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { createTestLists } from './test-lists.ts';

test('a list belongs to one project and one content', () => {
  const lists = createTestLists(mkdtempSync(join(tmpdir(), 'lgtm-lists-')));
  lists.save('shop', 'v1', { ran: ['ราคา is shown'], skipped: [] });
  expect(lists.read('shop', 'v1')).toEqual({ ran: ['ราคา is shown'], skipped: [] });
  expect(lists.read('shop', 'v2')).toBeNull();
  expect(lists.read('blog', 'v1')).toBeNull();
});

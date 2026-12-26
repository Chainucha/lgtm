import { expect, test } from 'vitest';
import { compareTests } from './test-list.ts';

test('a removed test and a newly skipped one are told apart', () => {
  const before = { ran: ['adds', 'removes', 'sorts'], skipped: ['slow'] };
  expect(compareTests(before, { ran: ['adds', 'filters'], skipped: ['sorts', 'slow'] })).toEqual({ gone: ['removes'], skipped: ['sorts'], added: 1 });
});

test('a test that was skipped before is no news, whether it stays skipped, runs or is gone', () => {
  const before = { ran: [], skipped: ['slow', 'old', 'flaky'] };
  expect(compareTests(before, { ran: ['slow'], skipped: ['flaky'] })).toEqual({ gone: [], skipped: [], added: 0 });
});

test('two tests with one name are named once, also when only one of them is gone', () => {
  expect(compareTests({ ran: ['same', 'same'], skipped: [] }, { ran: ['same'], skipped: [] }).gone).toEqual(['same']);
  expect(compareTests({ ran: ['same', 'same'], skipped: [] }, { ran: [], skipped: [] }).gone).toEqual(['same']);
});

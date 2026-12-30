import { expect, test } from 'vitest';
import { isTooFull, limitEnds } from './usage-limit.ts';

const now = new Date(2026, 11, 26, 14, 0).getTime();
const at = (...args: [number, number, number, number, number]) => new Date(...args).getTime();

// The first four were found in real session logs.
test.each([
  ["You've hit your 5-hour limit · resets 5:40pm (Asia/Bangkok)", at(2026, 11, 26, 17, 40)],
  ["You've hit your 5-hour limit · resets 3:10am (Asia/Bangkok) · out of usage credits", at(2026, 11, 27, 3, 10)],
  ["You've hit your weekly limit · resets 12pm (Asia/Bangkok)", at(2026, 11, 27, 12, 0)],
  ["You've hit your session limit · resets 3:20am (Asia/Bangkok)", at(2026, 11, 27, 3, 20)],
  ["You've hit your weekly limit · resets Jan 2, 9am (Asia/Bangkok)", at(2027, 0, 2, 9, 0)],
  ["You've hit your weekly limit", now + 30 * 60_000],
  ["API Error: Can't reach the API server", null],
  ["The page says: You've hit your 5-hour limit · resets 5:40pm", null],
])('%s', (answer, expected) => {
  expect(limitEnds(answer, now)).toBe(expected);
});

test('Claude says when it stopped an agent whose conversation was full again at once', () => {
  // Recorded with Claude Code 2.1.358 on 31 December 2026.
  expect(isTooFull('Autocompact is thrashing: the context refilled to the limit')).toBe(true);
  expect(isTooFull('LGTM: failed - the log says: Autocompact is thrashing')).toBe(false);
});

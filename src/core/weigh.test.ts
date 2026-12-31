import { expect, test } from 'vitest';
import { amount, NO_TOKENS, weigh } from './weigh.ts';

const million = 1_000_000;

test('each kind of token counts by its price beside an input token of the same model', () => {
  const each = (tokens: object, model = 'claude-opus-5-6') => weigh(model, { ...NO_TOKENS, ...tokens });
  expect(each({ input: million })).toBe(million);
  expect(each({ write5m: million })).toBe(1.25 * million);
  expect(each({ write1h: million })).toBe(2 * million);
  expect(each({ output: million })).toBe(5 * million);
  expect(each({ input: 1, write5m: 4, write1h: 1, output: 2 })).toBe(18);
});

test('what was read from the cache counts by the model, and a model that lgtm does not know counts the usual tenth', () => {
  const read = (model: string) => weigh(model, { ...NO_TOKENS, read: million });
  for (const model of ['claude-fable-5-1', 'claude-fable-5-2', 'claude-mythos-5-2']) expect(read(model), model).toBe(25_000);
  for (const model of ['claude-opus-5-5', 'claude-opus-5-6', 'claude-sonnet-5-5', 'claude-sonnet-5-6-20261101']) expect(read(model), model).toBe(50_000);
  // The date of Opus 5 begins like the number of a later model.
  for (const model of ['claude-haiku-5-5', 'claude-opus-4-8', 'claude-opus-5-20260601', 'claude-fable-5-20260101', 'claude-sonnet-6', '']) expect(read(model), model).toBe(100_000);
});

test('an amount is short, and never looks like nothing when it is something', () => {
  const words = [0.4, 1, 999, 1_499, 640_400, 999_999, million, 16_234_567, 15 * million, 1_234 * million].map(amount);
  expect(words).toEqual(['1', '1', '999', '1,000', '640,000', '1 million', '1 million', '16.23 million', '15 million', '1,234 million']);
});

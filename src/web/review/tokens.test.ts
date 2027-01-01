import { expect, test } from 'vitest';
import { NO_TOKENS } from '../../core/weigh.ts';
import type { Review } from '../api.ts';
import { nextLimit, readTokens, usedLine } from './tokens.ts';

const loop = [{ id: 'plan', name: 'Plan' }, { id: 'do', name: 'Do' }] as Review['loop'];
const row = (step: string, model: string, used: number, more = {}) => ({ ...NO_TOKENS, step, who: 'agent' as const, model, used, ...more });
const tokens = (more: Partial<NonNullable<Review['tokens']>> = {}) => ({
  used: 60, limit: null, missing: false,
  rows: [row('plan', 'claude-opus-5-6', 30, { input: 10, output: 4 }), row('plan', 'claude-haiku-5-5', 10, { input: 10, write5m: 1, write1h: 2 }), row('do', 'claude-opus-5-6', 15, { who: 'you', read: 7 }), row('do', 'claude-opus-5-6', 5, { who: 'adviser', output: 1 })],
  ...more,
});

test('the raw counts, the steps and the models all come from the same rows, and the adviser stands alone', () => {
  const { kinds, steps, models } = readTokens(tokens(), loop);
  expect(kinds).toEqual({ input: 20, written: 3, read: 7, output: 5 });
  expect(steps).toEqual([{ name: 'Plan', used: 40, models: ['claude-opus-5-6', 'claude-haiku-5-5'] }, { name: 'Do', used: 15, models: ['claude-opus-5-6'] }, { name: 'Adviser', used: 5, models: ['claude-opus-5-6'] }]);
  expect(models).toEqual([{ name: 'claude-opus-5-6', used: 50 }, { name: 'claude-haiku-5-5', used: 10 }]);
});

test('the other agents that help a loop have a row of their own', () => {
  const helper = (step: string) => row(step, 'claude-opus-5-6', 5, { who: 'adviser' });
  expect(readTokens(tokens({ rows: [helper('help:researcher'), helper('help:brainstorm')] }), loop).steps.map(({ name }) => name)).toEqual(['Researcher', 'Brainstorm']);
});

test('the line never says 0 or a number as if it were all of it', () => {
  const line = (more: Partial<NonNullable<Review['tokens']>>) => usedLine(tokens(more));
  expect(line({ used: 16_200_000 })).toBe('16.2 million');
  expect(line({ used: 16_200_000, limit: 15_000_000 })).toBe('16.2 million of 15 million');
  expect(line({ used: 1_200_000, limit: 15_000_000, missing: true })).toBe('At least 1.2 million of 15 million');
  expect(line({ used: 0, rows: [], missing: true, limit: 15_000_000 })).toBe('Not known');
});

test('the page suggests a limit with as much room again as the old one had', () => {
  expect([nextLimit({ used: 16_200_000, limit: 15_000_000 }), nextLimit({ used: 160_000, limit: 100_000 }), nextLimit({ used: 999_500_000, limit: 990_000_000 })]).toEqual([32, 1, 1000]);
});

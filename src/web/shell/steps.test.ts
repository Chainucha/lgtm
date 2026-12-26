import { expect, test } from 'vitest';
import type { StepLine } from '../../server/review.ts';
import { around, fitSteps, type Widths, widthOf } from './steps.ts';

const PHONE = 358;
const widths: Widths = { block: 24, many: 40, arrow: 12, now: () => 110 };
const steps = (all: number, at: number) => Array.from({ length: all }, (_, i): StepLine => ({ name: `s${i + 1}`, who: 'main', state: i < at ? 'past' : i === at ? 'now' : 'next' }));
const drawn = (all: number, at: number, room = PHONE) => fitSteps(steps(all, at), room, widths).map((one) => (one.kind === 'many' ? `${one.count} ${one.state}` : one.step.name)).join(' ');

test('all steps stand in the row while they fit', () => {
  expect(drawn(7, 3)).toBe('s1 s2 s3 s4 s5 s6 s7');
});

test('the steps behind you stand together first, and then those to come', () => {
  expect(drawn(10, 5)).toBe('5 past s6 s7 s8 s9 s10');
  expect(drawn(12, 1)).toBe('s1 s2 10 next');
  expect(drawn(5, 5, 100)).toBe('5 past');
});

test('a small drawing has the step of now between its neighbours', () => {
  const names = (all: number, at: number) => around(steps(all, at)).map(({ name }) => name).join(' ');
  expect([names(7, 3), names(7, 0), names(7, 6), names(7, 7), names(0, 0)]).toEqual(['s3 s4 s5', 's1 s2', 's6 s7', 's7', '']);
});

test('no loop is wider than a phone', () => {
  for (let all = 1; all <= 20; all++) {
    for (let at = 0; at <= all; at++) expect(widthOf(fitSteps(steps(all, at), PHONE, widths), widths)).toBeLessThanOrEqual(PHONE);
  }
});

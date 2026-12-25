import { expect, test } from 'vitest';
import type { Risk } from '../../core/task.ts';
import type { Verdict } from '../../core/proof.ts';
import { isLastYes, isPassed, missedBefore, nextStop, stopsOf } from './stops.ts';

const P = 'proven', C = 'claim only', J = 'yours to judge', F = 'check failed';
const decisions = (...list: Verdict[]) => list.map((verdict, i) => ({ decision: { id: `d${i + 1}`, text: '' }, verdict, outOfDate: false, shows: [], look: '', looked: false }));
const parts = (...list: [Risk, boolean?][]) => list.map(([risk, approved = false], i) => ({ id: `p${i + 1}`, name: '', risk, changesDatabase: false, approved }));
const way = (verdicts: Verdict[], risks: [Risk, boolean?][] = [], yourTurn = true) =>
  stopsOf({ decisions: decisions(...verdicts), parts: parts(...risks), yourTurn }).map(({ key, yes }) => (yes ? `${key} yes(${yes.join(' ')})` : key)).join(', ');

test('one stop has the yes in it, and a task without decisions has only the yes', () => {
  expect(way([J])).toBe('decision d1 yes()');
  expect(way([P, P, P], [['low'], ['medium']])).toBe('together yes(p1 p2)');
  expect(way([], [['low']])).toBe('yes yes(p1)');
});

test('what needs your eyes comes first, what is proven stands together, then high-risk parts, then the rest', () => {
  expect(way([J, P, P, P, C], [['high'], ['medium'], ['low']])).toBe('decision d5, decision d1, together, part p1 yes(p1), yes yes(p2 p3)');
  expect(way([P, F, J, P, C, P, P, P, P, J])).toBe('decision d2, decision d5, decision d3, decision d10, together, yes yes()');
  expect(way([P, J])).toBe('decision d2, decision d1, yes yes()');
});

test('proof that is out of date is not proven', () => {
  const [one, two] = decisions(P, P);
  expect(stopsOf({ decisions: [one!, { ...two!, outOfDate: true }], parts: [], yourTurn: true }).map(({ key }) => key)).toEqual(['decision d2', 'decision d1', 'yes']);
});

test('without a lower-risk part the last high-risk part has the last yes', () => {
  expect(way([P], [['high'], ['high']])).toBe('decision d1, part p1 yes(p1), part p2 yes(p2)');
  expect(way([P], [['high'], ['low', true]])).toBe('decision d1, part p1 yes(p1)');
  expect(isLastYes(parts(['high', true], ['high']), ['p2'])).toBe(true);
  expect(isLastYes(parts(['high'], ['high']), ['p2'])).toBe(false);
  expect(isLastYes([], [])).toBe(true);
});

test('a part keeps its stop after its yes, so the numbers stay', () => {
  expect(way([P], [['high', true], ['low']])).toBe('decision d1, part p1 yes(p1), yes yes(p2)');
});

test('while it is not your turn there is no yes', () => {
  expect(way([P, P, J], [['high'], ['low']], false)).toBe('decision d3, together');
});

test('on goes to what you have not passed, and a yes waits for all before it', () => {
  const stops = stopsOf({ decisions: decisions(J, P, P, C), parts: parts(['high'], ['low']), yourTurn: true });
  const passed = (...seen: string[]) => (stop: (typeof stops)[number]) => isPassed(stop, new Set(seen), parts(['high'], ['low']));
  const [claim, judge, together, high, yes] = stops;
  expect(nextStop(stops, claim!, passed('d4', 'd1'))).toBe(together);
  expect(nextStop(stops, yes!, passed('d4'))).toBe(judge);
  expect(nextStop(stops, claim!, () => true)).toBe(judge);
  expect(nextStop(stops, yes!, () => true)).toBeNull();
  expect(missedBefore(stops, high!, passed('d4', 'd1', 'd2'))).toBe(together);
  expect(missedBefore(stops, high!, passed('d4', 'd1', 'd2', 'd3'))).toBeNull();
  expect(missedBefore(stops, yes!, passed('d4', 'd1', 'd2', 'd3'))).toBe(high);
});

import { expect, test } from 'vitest';
import type { Verdict } from '../../core/proof.ts';
import type { Tree } from '../shell/blocks.ts';
import { type Decided, drawingOf, idOf, isUnder, readDecisions } from './decided.ts';

const P = 'proven', C = 'claim only';
const make = (...list: [Verdict, number?][]) =>
  list.map(([verdict, after], i) => ({ decision: { id: `d${i + 1}`, text: `t${i + 1}`, ...(after && { after: `d${after}` }) }, verdict, outOfDate: false, shows: [], look: '', looked: false }));
const ids = (list: ReturnType<typeof readDecisions>['all']) => list.map(idOf).join(' ');

test('without parents the ones that need your eyes come first, and nothing looks like a tree', () => {
  const { all, isTree, folds } = readDecisions(make([P], [C], [P]));
  expect([ids(all), isTree, folds]).toEqual(['d2 d1 d3', false, []]);
});

test('with parents the order of asking stays, whatever is proven', () => {
  const { all, tops, isTree } = readDecisions(make([P], [C, 1], [P], [C, 2], [P, 3]));
  expect([ids(all), ids(tops), isTree]).toEqual(['d1 d2 d4 d3 d5', 'd1 d3', true]);
});

test('from nine decisions on, a branch folds only when all of it is proven', () => {
  const nine = make([P], [P, 1], [P, 1], [C], [P, 4], [P, 5], [P], [C, 7], [P]);
  const { folds, all } = readDecisions(nine);
  expect(ids(folds)).toBe('d1');
  expect(all.filter((one) => isUnder(one, folds[0]!)).map(idOf)).toEqual(['d2', 'd3']);
  expect(readDecisions(nine.slice(0, 8)).folds).toEqual([]);
});

const arrows = ({ key, children }: Tree<Decided | null>): string[] => children.flatMap((child) => [`${key} -> ${child.key}`, ...arrows(child)]);

test('the task has an arrow to each decision, and each decision to those that follow from it', () => {
  expect(arrows(drawingOf(readDecisions(make([P], [C, 1], [P], [C, 2])).tops))).toEqual(['task -> d1', 'd1 -> d2', 'd2 -> d4', 'task -> d3']);
  expect(arrows(drawingOf(readDecisions(make([P], [C])).tops))).toEqual(['task -> d2', 'task -> d1']);
});

test('a folded decision keeps its own arrow and hides those below it', () => {
  const { tops } = readDecisions(make([P], [P, 1], [P, 2], [C]));
  expect(arrows(drawingOf(tops, (one) => idOf(one) === 'd1'))).toEqual(['task -> d1', 'task -> d4']);
});

test('decisions that point at each other are all still there', () => {
  const [one, two, three] = make([P], [P], [P]);
  const damaged = [{ ...one!, decision: { ...one!.decision, after: 'd2' } }, { ...two!, decision: { ...two!.decision, after: 'd1' } }, { ...three!, decision: { ...three!.decision, after: 'd9' } }];
  expect(readDecisions(damaged)).toMatchObject({ isTree: false, all: [{ number: 1 }, { number: 2 }, { number: 3 }] });
});

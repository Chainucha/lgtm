import { expect, test } from 'vitest';
import { GAP, INDENT, place, type Placed, rowOf, type Tree } from './blocks.ts';

const PHONE = 358;
const DESKTOP = 1104;
const tree = (key: string, ...children: Tree<null>[]): Tree<null> => ({ key, item: null, children });
const leaves = (n: number) => Array.from({ length: n }, (_, i) => tree(`leaf ${i + 1}`));
const formOf = (one: Tree<null>, room: number) => place(one, room).form;

/** How wide every block ends up, by its key. */
function widths({ key, form, children }: Placed<null>, room: number): Record<string, number> {
  const of = (i: number) => (form?.kind === 'beside' ? form.widths[i]! : room / (form as { columns: number }).columns - INDENT);
  return Object.assign({ [key]: room }, ...children.map((child, i) => widths(child, of(i))));
}

test('blocks stand side by side when they all fit, and hang below each other when they do not', () => {
  expect(formOf(tree('top', ...leaves(2)), PHONE)).toMatchObject({ kind: 'beside' });
  expect(formOf(tree('top', ...leaves(3)), PHONE)).toEqual({ kind: 'hanging', columns: 1, rows: 3 });
  expect(formOf(tree('top', ...leaves(5)), DESKTOP)).toMatchObject({ kind: 'beside' });
});

test('on a wide page many blocks hang in several columns', () => {
  expect(formOf(tree('top', ...leaves(12)), DESKTOP)).toEqual({ kind: 'hanging', columns: 4, rows: 3 });
});

test('only the branch that is too wide hangs, and it gets the room the others leave', () => {
  const { form, children } = place(tree('top', tree('a'), tree('b', ...leaves(5)), tree('c')), 848);
  expect(form).toMatchObject({ kind: 'beside' });
  expect(children.map((one) => one.form?.kind)).toEqual([undefined, 'hanging', undefined]);
  const [a, b, c] = (form as { widths: number[] }).widths;
  expect([a, c]).toEqual([190, 190]);
  expect(a! + b! + c! + 2 * GAP).toBe(848);
});

test('a chain of single blocks goes straight down and needs no more width', () => {
  const chain = (n: number): Tree<null> => tree(`level ${n}`, ...(n < 9 ? [chain(n + 1)] : []));
  expect(new Set(Object.values(widths(place(chain(1), PHONE), PHONE)))).toEqual(new Set([PHONE]));
});

test('three levels deep, no block on a phone is narrower than its text needs', () => {
  const deep = tree('top', tree('a', ...leaves(3)), tree('b', tree('c', ...leaves(2)), tree('d')), tree('e'));
  expect(Math.min(...Object.values(widths(place(deep, PHONE), PHONE)))).toBeGreaterThanOrEqual(150);
});

test('the steps run left to right when each has room, and top to bottom when not', () => {
  expect([rowOf(3, DESKTOP), rowOf(6, DESKTOP)].map((row) => row !== null)).toEqual([true, true]);
  expect([rowOf(3, PHONE), rowOf(3, 720), rowOf(9, DESKTOP)]).toEqual([null, null, null]);
});

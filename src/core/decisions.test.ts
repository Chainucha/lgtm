import { expect, test } from 'vitest';
import { type Branch, inOrder, treeOf } from './decisions.ts';

type One = { id: string; after?: string };
/** "1 2<1" is two decisions, the second under the first. */
const read = (text: string): One[] => text.split(' ').map((one) => ({ id: one.split('<')[0]!, ...(one.includes('<') && { after: one.split('<')[1]! }) }));
const tree = (text: string) => treeOf(read(text), (one) => one);
const draw = (branches: Branch<One>[]): string => branches.map(({ number, answers }) => (answers.length ? `${number}(${draw(answers)})` : `${number}`)).join(' ');

test.each([
  ['1 2 3', '1 2 3'],
  ['1 2<1 3 4<2 5<3', '1(2(4)) 3(5)'],
  ['1 2<1 3<1 4<1', '1(2 3 4)'],
  // Only damaged data looks like this.
  ['1<9 2<1', '1(2)'],
  ['1<1 2<1', '1(2)'],
  ['1<2 2<1 3<1', '1(3) 2'],
  ['1<3 2<1 3<2 4<3 5<4', '1 2 3(4(5))'],
])('%s hangs together as %s', (text, drawn) => {
  expect(draw(tree(text))).toBe(drawn);
  expect(inOrder(tree(text))).toHaveLength(read(text).length);
});

test('an answer stands right under its question, also when it was asked later', () => {
  expect(inOrder(tree('1 2<1 3 4<2 5<3')).map(({ number }) => number)).toEqual([1, 2, 4, 3, 5]);
});

test('a long chain is no problem', () => {
  const chain = Array.from({ length: 2000 }, (_, i) => (i ? `${i + 1}<${i}` : '1')).join(' ');
  expect(inOrder(tree(chain))).toHaveLength(2000);
});

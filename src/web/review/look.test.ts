import { expect, test } from 'vitest';
import type { Shown } from '../api.ts';
import { comparisons, isPick, pickedIn, pickedKey, pickFor, pickText, step, UNDO } from './look.ts';

const picture = { size: 'phone' as const, src: '/p.png', width: 1, height: 1 };
const shown = (more: Partial<Shown>): Shown => ({ decision: 'd1', kind: 'page', what: '/', result: 'passed', note: '', pictures: [picture], before: null, ...more });

test('versions of a design are compared together, each with a letter', () => {
  const [all] = comparisons([shown({ kind: 'design', name: 'A: calm' }), shown({ kind: 'design', name: 'Dark list' }), shown({ kind: 'test', pictures: [] })]);
  expect(all).toMatchObject({ kind: 'versions', looks: [{ key: 'A', name: 'calm' }, { key: 'B', name: 'Dark list' }] });
});

test('a page is compared with how it was, and a new page stands alone', () => {
  const [changed, fresh] = comparisons([shown({ before: { label: 'Before this task', pictures: [picture], same: true } }), shown({ what: '/new' })]);
  expect(changed).toMatchObject({ kind: 'before', same: true, looks: [{ key: 'Before' }, { key: 'After' }] });
  expect(fresh).toMatchObject({ kind: 'one', title: '/new' });
});

test('on a second look a page is compared with the last try, and you can keep that one', () => {
  const [again] = comparisons([shown({ before: { label: 'Last try', pictures: [picture], same: false } })]);
  expect(again!.looks.map(({ key }) => key)).toEqual(['Last try', 'Now']);
  expect([pickedIn(again!, UNDO), pickedIn(again!, 'Larger')]).toEqual(['Last try', null]);
});

test('one design without others is not a choice', () => {
  expect(comparisons([shown({ kind: 'design', name: 'Ranking' })])).toMatchObject([{ kind: 'one', title: 'Ranking' }]);
});

test('a pick can be read back from its comment', () => {
  const text = pickText({ key: 'B', name: 'Dark list', note: '', pictures: [] });
  expect([isPick(text), pickedKey(text), isPick(UNDO), isPick('Use version B but bigger')]).toEqual([true, 'B', true, false]);
});

test('versions go round and two columns never show the same one', () => {
  expect([step(2, 1, 3), step(0, -1, 3)]).toEqual([0, 2]);
  expect(pickFor('right', 0, { left: 0, right: 1 })).toEqual({ left: 1, right: 0 });
  expect(pickFor('left', 2, { left: 0, right: 1 })).toEqual({ left: 2, right: 1 });
});

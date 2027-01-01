import { expect, test } from 'vitest';
import type { Difference } from '../../core/proof.ts';
import type { Shown } from '../api.ts';
import { comparisons, deletedText, differenceFrom, framed, isPick, olderNotes, pickedIn, pickedKey, pickFor, pickText, sawText, startOf, step, UNDO } from './look.ts';

const picture = { size: 'phone' as const, src: '/p.png', width: 1, height: 1 };
const box = { x: 0, y: 0, width: 8, height: 8 };
const areas: Difference = { kind: 'areas', boxes: [box, box] };
const shown = (more: Partial<Shown>): Shown => ({ decision: 'd1', kind: 'page', what: '/', result: 'passed', note: '', pictures: [picture], against: [], ...more });
const design = (name: string) => shown({ kind: 'design', name, what: 'a.png' });

test('versions of a design are compared together, each with a letter', () => {
  const [all] = comparisons([design('A: calm'), design('Dark list'), shown({ kind: 'test', pictures: [] })]);
  expect(all).toMatchObject({ kind: 'versions', looks: [{ key: 'A', name: 'calm' }, { key: 'B', name: 'Dark list' }] });
});

test('a page stands with its older looks, and "Now" is the last', () => {
  const older = { note: '', looks: [{ picture, difference: areas }] };
  const [page] = comparisons([shown({ against: [{ ...older, label: 'Before' }, { ...older, label: 'Last try' }] })]);
  expect(page).toMatchObject({ kind: 'page', title: '/' });
  expect(page!.looks.map(({ key }) => key)).toEqual(['Before', 'Last try', 'Now']);
  expect([pickedIn(page!, UNDO), pickedIn(page!, 'Larger')]).toEqual(['Before', null]);
});

test('a look whose pictures are gone says so, with the day when somebody knows it', () => {
  const textOf = (more: Partial<Shown>) => comparisons([shown({ pictures: [], ...more })])[0]!.looks.map(({ deletedAt }) => deletedAt === undefined ? null : deletedText(deletedAt));
  expect([textOf({}), textOf({ deletedAt: null }), textOf({ deletedAt: new Date(2026, 1, 5).getTime() })]).toEqual([[null], ['No picture is left.'], [expect.stringMatching(/^The pictures were deleted on 5 February/)]]);
});

test('steps of a flow are numbered, and none can be picked', () => {
  const [flow] = comparisons([shown({ kind: 'step', name: '1: before your yes', what: 'a.png' }), shown({ kind: 'step', name: 'merged', what: '/b' })]);
  expect(flow).toMatchObject({ kind: 'steps', looks: [{ key: '1', name: 'before your yes', byWorker: true }, { key: '2', name: 'merged', byWorker: false }] });
  expect(pickedIn(flow!, pickText({ key: '1', name: 'before your yes' }))).toBeNull();
});

test('older evidence with a single design, or with "Before" and "After", is no choice', () => {
  expect(comparisons([design('Ranking')])).toMatchObject([{ kind: 'steps', title: 'Ranking' }]);
  expect(comparisons([design('Before'), design('After')])).toMatchObject([{ kind: 'steps', looks: [{ name: 'Before' }, { name: 'After' }] }]);
});

test('what is different is known for each width and each older look', () => {
  const page = shown({ against: [{ label: 'Before', note: '', looks: [{ picture, difference: areas }] }] });
  expect(differenceFrom(page, 'Before', 'phone')).toEqual(areas);
  expect([differenceFrom(page, 'Before', 'desktop'), differenceFrom(page, 'Last try', 'phone')]).toEqual([null, null]);
});

const changed = { changed: true, text: 'Larger prices' };
const unchanged = { changed: false, text: 'Nothing changed' };
test.each<[string, Parameters<typeof sawText>, { text: string; doubt: boolean }]>([
  ['a claimed change that no picture shows is doubted', [{ kind: 'same' }, changed], { text: 'The worker names a change, but lgtm sees none in the picture.', doubt: true }],
  ['it is not doubted when the picture is cut off', [{ kind: 'same' }, changed, true], { text: 'lgtm sees no change in the picture. A part of this page scrolls on its own, so the change can be further down.', doubt: false }],
  ['a very small difference is not called no change', [{ kind: 'same', faint: true }, changed], { text: 'lgtm sees only a very small difference in colour, which can also come from the browser.', doubt: false }],
  ['no change and none claimed fits', [{ kind: 'same' }, unchanged], { text: 'lgtm sees no change in the picture.', doubt: false }],
  ['a change that the worker denies is doubted', [areas, unchanged], { text: 'The worker says nothing changed, but lgtm sees a change. 2 areas changed.', doubt: true }],
  ['a claimed change is counted', [areas, changed], { text: '2 areas changed.', doubt: false }],
  ['moved content is not a change of its own', [{ kind: 'moved', boxes: [box] }, changed], { text: '1 area changed, and the rest moved up or down.', doubt: false }],
  ['content that only moved', [{ kind: 'moved', boxes: [] }, changed], { text: 'Content moved up or down. Nothing else changed.', doubt: false }],
  ['a page that is new all over has no marks', [{ kind: 'most' }, changed], { text: 'Most of the page changed, so no areas are marked.', doubt: false }],
])('%s', (_name, given, expected) => {
  expect(sawText(...given)).toEqual(expected);
});

test('a pick can be read back from its comment', () => {
  const text = pickText({ key: 'B', name: 'Dark list' });
  expect([isPick(text), pickedKey(text), isPick(UNDO), isPick('Use version B but bigger')]).toEqual([true, 'B', true, false]);
});

test('versions go round and two columns never show the same one', () => {
  expect([step(2, 1, 3), step(0, -1, 3)]).toEqual([0, 2]);
  expect(pickFor('right', 0, { left: 0, right: 1 })).toEqual({ left: 1, right: 0 });
  expect(pickFor('left', 2, { left: 0, right: 1 })).toEqual({ left: 2, right: 1 });
});

test('an older look without a picture says why, and a new page is no warning', () => {
  const notes = (label: 'Before' | 'Last try', note: string, looks: Shown['against'][number]['looks'] = []) => olderNotes(shown({ against: [{ label, note, looks }] }));
  expect(notes('Before', 'This page is new')).toEqual([{ text: 'This page is new.', isNew: true }]);
  expect(notes('Before', 'The page answered with 500')).toEqual([{ text: 'No picture from before. The page answered with 500.', isNew: false }]);
  expect(notes('Last try', 'The file is gone.')).toEqual([{ text: 'No picture of the last try. The file is gone.', isNew: false }]);
  expect(notes('Before', 'The site moved on to /login', [{ picture, difference: null }])).toEqual([{ text: 'Before: The site moved on to /login.', isNew: false }]);
});

test('a page has no older look to flip to when there is no picture of it', () => {
  const [page] = comparisons([shown({ against: [{ label: 'Before', note: 'This page is new', looks: [] }] })]);
  expect(page!.looks.map(({ key }) => key)).toEqual(['Now']);
});

test('a frame gets a little room around the box and stays in the picture', () => {
  const page = { width: 390, height: 800 };
  expect(framed({ x: 40, y: 80, width: 100, height: 16 }, page)).toEqual({ x: 34, y: 74, width: 112, height: 28 });
  expect(framed({ x: 0, y: 792, width: 390, height: 8 }, page)).toEqual({ x: 0, y: 786, width: 390, height: 14 });
});

const at = (label: 'Before' | 'Last try', ...ys: number[]) => ({ label, note: '', looks: [{ picture, difference: { kind: 'areas' as const, boxes: ys.map((y) => ({ ...box, y })) } }] });
test.each([
  ['a little above the first area', [at('Before', 500, 900)], 'Before', 468],
  ['at the top when nothing is marked', [at('Before')], 'Before', 0],
  ['at the same place for both older looks when both first areas fit', [at('Before', 500), at('Last try', 600)], 'Last try', 468],
  ['at its own area when that would be out of sight', [at('Before', 500), at('Last try', 1500)], 'Last try', 1468],
] as const)('a picture begins %s', (_name, against, label, expected) => {
  expect(startOf(shown({ against: [...against] }), label, 'phone')).toBe(expected);
});

import { expect, test } from 'vitest';
import type { Arrow } from './graph.ts';
import { placeParts, roomFor } from './places.ts';

/** `[[], [1], [1], [2, 3]]`: part 1 comes first, then 2 and 3, then 4. */
const drawing = (after: number[][], width: number, high = (number: number) => 70 + ((number * 53) % 160)) => {
  const ids = after.map((_, i) => i + 1);
  const arrows = after.flatMap((all, i): Arrow[] => all.map((from) => ({ from, to: i + 1, lit: false })));
  const room = roomFor(ids, arrows, width);
  const places = placeParts(room, arrows, new Map([...ids.map((id): [string, number] => [`${id}`, high(id)]), ['whole', 200], ['key', 130]]));
  const boxes = ids.map((id) => ({ id, ...places.cards.get(id)!, width: room.widths.get(id)!, height: high(id) }));
  return { room, places, boxes, arrows };
};
type Rect = { x: number; y: number; width: number; height: number };
const touch = (a: Rect, b: Rect) => a.x < b.x + b.width - 0.01 && b.x < a.x + a.width - 0.01 && a.y < b.y + b.height - 0.01 && b.y < a.y + a.height - 0.01;

const PHONE = 358;
const DESK = 1376;
const cases: [string, number[][]][] = [
  ['the parts of the picture you chose', [[], [1], [1], [2, 3], [4]]],
  ['a chain', [[], [1], [2], [3], [4], [5], [6]]],
  ['one before many', [[], [1], [1], [1], [1], [1]]],
  ['an arrow that skips parts', [[], [1], [2], [1, 3], [1, 2, 4]]],
  ['two chains', [[], [], [1], [2], [3], [4]]],
  ['no order', [[], [], [], [], []]],
  ['one part', [[]]],
];

test.each(cases.flatMap(([name, after]) => [PHONE, 700, 1000, DESK].map((width) => [name, width, after] as const)))('%s at %i px: no card, arrow or box lies on another', (_, width, after) => {
  const { room, places, boxes, arrows } = drawing(after, width);
  expect(room.width).toBeLessThanOrEqual(width);
  expect(boxes.filter((box) => box.x < -0.01 || box.x + box.width > room.width + 0.01)).toEqual([]);
  const extras: Rect[] = [...(places.whole ? [{ ...places.whole, height: 200 }] : []), ...(places.key ? [{ ...places.key, height: 130 }] : [])];
  const all = [...boxes, ...extras];
  expect(all.flatMap((a, i) => all.slice(i + 1).filter((b) => touch(a, b)))).toEqual([]);
  expect(places.lines).toHaveLength(arrows.length);
  const legs = places.lines.flatMap(({ points }) => points.slice(1).map((b, i): Rect => {
    const a = points[i]!;
    return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), width: Math.abs(a.x - b.x) + 0.1, height: Math.abs(a.y - b.y) + 0.1 };
  }));
  expect(legs.flatMap((leg) => all.filter((box) => touch({ ...leg, x: leg.x - 0.05, y: leg.y - 0.05 }, { ...box, x: box.x + 0.2, y: box.y + 0.2, width: box.width - 0.4, height: box.height - 0.4 })))).toEqual([]);
  expect(all.every(({ y, height }) => y + height <= places.bottom + 0.01)).toBe(true);
});

test('The parts run from left to right on a computer and from top to bottom on a phone', () => {
  const after = cases[0]![1];
  const desk = drawing(after, DESK);
  const phone = drawing(after, PHONE);
  for (const { from, to } of desk.arrows) {
    expect(desk.places.cards.get(from)!.x).toBeLessThan(desk.places.cards.get(to)!.x);
    expect(phone.places.cards.get(from)!.y).toBeLessThan(phone.places.cards.get(to)!.y);
  }
  expect(desk.places.cards.get(4)!.y).toBe(desk.places.cards.get(2)!.y);
  expect(phone.places.cards.get(2)!.y).toBe(phone.places.cards.get(3)!.y);
});

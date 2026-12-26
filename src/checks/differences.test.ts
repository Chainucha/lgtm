import { PNG } from 'pngjs';
import { expect, test } from 'vitest';
import type { Box } from '../core/proof.ts';
import { differenceOf } from './differences.ts';

type Colour = [number, number, number];
type Block = { x: number; y: number; width: number; height: number; colour: Colour };

const WIDTH = 240;
const LINE = 24;
const WHITE: Colour = [255, 255, 255];
const BLACK: Colour = [20, 20, 20];
const GREEN: Colour = [60, 200, 90];
const RED: Colour = [220, 40, 40];
const ONE = { before: 1, now: 1 } as const;
const SHARP = { before: 2, now: 2 } as const;

function picture(height: number, blocks: Block[], { width = WIDTH, background = WHITE } = {}): Buffer {
  const png = new PNG({ width, height });
  const paint = (block: Block) => {
    for (let y = block.y; y < block.y + block.height; y++) {
      for (let x = block.x; x < block.x + block.width; x++) png.data.set([...block.colour, 255], (y * width + x) * 4);
    }
  };
  [{ x: 0, y: 0, width, height, colour: background }, ...blocks].forEach(paint);
  return PNG.sync.write(png);
}

/** Looks like a line of text. Every row of every line is different, as in real text. */
const text = (id: number, y: number, colour = BLACK): Block[] =>
  Array.from({ length: 12 }, (_, row) => ({ x: 10 + ((id * 12 + row) % 90), y: y + row, width: 20 + Math.floor((id * 12 + row) / 90), height: 1, colour }));

const button = (y: number, colour = GREEN): Block => ({ x: 160, y, width: 40, height: 14, colour });
const banner = (y: number, height: number): Block => ({ x: 0, y, width: WIDTH, height, colour: [255, 230, 200] });

/** A page with one line of text for each id, from top to bottom. */
const lines = (ids: number[], top = 0) => ids.flatMap((id, i) => text(id, top + i * LINE));
const TWENTY = Array.from({ length: 20 }, (_, i) => i);
const HEIGHT = TWENTY.length * LINE;
const page = picture(HEIGHT, [...lines(TWENTY), button(240)]);

function boxesIn(before: Buffer, now: Buffer, kind: 'areas' | 'moved'): Box[] {
  const difference = differenceOf(before, now, ONE);
  expect(difference.kind).toBe(kind);
  return 'boxes' in difference ? difference.boxes : [];
}

/** A box may be a little larger than the change, because it is there to look at. */
function expectAround(box: Box | undefined, change: Box) {
  const room = 16;
  expect(box).toBeDefined();
  expect(box!.x).toBeLessThanOrEqual(change.x);
  expect(box!.y).toBeLessThanOrEqual(change.y);
  expect(box!.x + box!.width).toBeGreaterThanOrEqual(change.x + change.width);
  expect(box!.y + box!.height).toBeGreaterThanOrEqual(change.y + change.height);
  expect(box!.width).toBeLessThanOrEqual(change.width + room);
  expect(box!.height).toBeLessThanOrEqual(change.height + room);
}

test('the same picture has no difference', () => {
  expect(differenceOf(page, page, ONE)).toEqual({ kind: 'same' });
});

test('the smallest step in colour and a few loose dots are the same, but not identical', () => {
  const noise: Block[] = [
    { x: 0, y: 0, width: WIDTH, height: 90, colour: [254, 254, 255] },
    { x: 220, y: 100, width: 2, height: 1, colour: BLACK },
  ];
  expect(differenceOf(page, picture(HEIGHT, [...noise, ...lines(TWENTY), button(240)]), ONE)).toEqual({ kind: 'same', faint: true });
});

test('slightly different dots all over the page are no change while they are loose', () => {
  const loose = Array.from({ length: 1_500 }, (_, i): Block => ({ x: (i * 7) % WIDTH, y: (i * 13) % HEIGHT, width: 1, height: 1, colour: [251, 252, 253] }));
  expect(differenceOf(picture(HEIGHT, []), picture(HEIGHT, loose), ONE)).toEqual({ kind: 'same', faint: true });
});

test.each<[Colour, Colour]>([[[249, 250, 251], [245, 246, 247]], [[250, 250, 250], [248, 250, 252]], [[42, 45, 52], [40, 43, 50]]])('a page whose colour goes from %j to %j is different almost everywhere', (from, to) => {
  expect(differenceOf(picture(HEIGHT, lines(TWENTY), { background: from }), picture(HEIGHT, lines(TWENTY), { background: to }), ONE)).toEqual({ kind: 'most' });
});

test('a card in a slightly different colour is found', () => {
  const card = (colour: Colour): Block => ({ x: 40, y: 96, width: 120, height: 80, colour });
  const boxes = boxesIn(picture(HEIGHT, [card([28, 28, 30])]), picture(HEIGHT, [card([32, 32, 34])]), 'areas');
  expect(boxes).toHaveLength(1);
  expectAround(boxes[0], card(BLACK));
});

test('one changed button gives one box around it', () => {
  const boxes = boxesIn(page, picture(HEIGHT, [...lines(TWENTY), button(240, RED)]), 'areas');
  expect(boxes).toHaveLength(1);
  expectAround(boxes[0], button(240));
});

test('a change as small as one digit is found', () => {
  const digit = { x: 215, y: 300, width: 5, height: 8 };
  const one = { ...digit, x: 217, width: 1, colour: BLACK };
  const seven = [one, { ...digit, height: 1, colour: BLACK }, { ...digit, y: 304, width: 3, height: 1, colour: BLACK }];
  const boxes = boxesIn(picture(HEIGHT, [...lines(TWENTY), one]), picture(HEIGHT, [...lines(TWENTY), ...seven]), 'areas');
  expect(boxes).toHaveLength(1);
  expect(boxes[0]!.width * boxes[0]!.height).toBeLessThanOrEqual(24 * 24);
});

test('a thin line in a slightly different colour is found', () => {
  const line = (colour: Colour) => ({ x: 8, y: 200, width: 200, height: 1, colour });
  const boxes = boxesIn(picture(HEIGHT, [...lines(TWENTY), line([229, 231, 235])]), picture(HEIGHT, [...lines(TWENTY), line([209, 213, 219])]), 'areas');
  expect(boxes).toHaveLength(1);
  expectAround(boxes[0], line(BLACK));
});

test('a new banner gives one box at the banner and none over the rest', () => {
  const now = picture(HEIGHT + 40, [...lines([0, 1]), banner(48, 40), ...lines(TWENTY.slice(2), 88), button(280)]);
  const boxes = boxesIn(page, now, 'moved');
  expect(boxes).toHaveLength(1);
  expectAround(boxes[0], banner(48, 40));
});

test('a new banner and a changed button further down give two boxes', () => {
  const now = picture(HEIGHT + 40, [...lines([0, 1]), banner(48, 40), ...lines(TWENTY.slice(2), 88), button(280, RED)]);
  const boxes = boxesIn(page, now, 'moved');
  expect(boxes).toHaveLength(2);
  expectAround(boxes[0], banner(48, 40));
  expectAround(boxes[1], button(280));
});

test('a gap that is rounded one dot larger below a new banner gives no box', () => {
  const now = picture(HEIGHT + 41, [...lines([0, 1]), banner(48, 40), ...lines(TWENTY.slice(2, 12), 88), ...lines(TWENTY.slice(12), 329), button(280)]);
  const boxes = boxesIn(page, now, 'moved');
  expect(boxes).toHaveLength(1);
  expectAround(boxes[0], banner(48, 40));
});

test('a new line of one dot below a new banner still gives a box', () => {
  const line = { x: 0, y: 325, width: WIDTH, height: 1, colour: BLACK };
  const now = picture(HEIGHT + 41, [...lines([0, 1]), banner(48, 40), ...lines(TWENTY.slice(2, 12), 88), line, ...lines(TWENTY.slice(12), 329), button(280)]);
  const boxes = boxesIn(page, now, 'moved');
  expect(boxes).toHaveLength(2);
  expectAround(boxes[1], line);
});

test('a line that was taken out gives a thin box where it was', () => {
  const before = picture(HEIGHT, lines(TWENTY));
  const now = picture(HEIGHT - LINE, lines(TWENTY.filter((id) => id !== 5)));
  const boxes = boxesIn(before, now, 'moved');
  expect(boxes).toHaveLength(1);
  expect(boxes[0]).toMatchObject({ x: 0, width: WIDTH });
  expect(boxes[0]!.height).toBeLessThanOrEqual(8);
  // Line 4 ends at 108, and line 6 now starts at 120.
  expect(boxes[0]!.y).toBeGreaterThanOrEqual(100);
  expect(boxes[0]!.y).toBeLessThanOrEqual(120);
});

test('a line that was taken out at the end gives a thin box at the bottom', () => {
  const now = picture(HEIGHT - LINE, lines(TWENTY.slice(0, -1)));
  const boxes = boxesIn(picture(HEIGHT, lines(TWENTY)), now, 'areas');
  expect(boxes).toHaveLength(1);
  expect(boxes[0]!.height).toBeLessThanOrEqual(8);
  expect(boxes[0]!.y + boxes[0]!.height).toBe(HEIGHT - LINE);
});

test('on a page shorter than the window, moved content gives no box at the empty end', () => {
  const short = TWENTY.slice(0, 8);
  const without = picture(HEIGHT, lines(short));
  const withBanner = picture(HEIGHT, [banner(0, 40), ...lines(short, 40)]);
  const added = boxesIn(without, withBanner, 'moved');
  expect(added).toHaveLength(1);
  expectAround(added[0], banner(0, 40));
  const removed = boxesIn(withBanner, without, 'moved');
  expect(removed).toHaveLength(1);
  expect(removed[0]).toMatchObject({ x: 0, y: 0, width: WIDTH });
});

test('a line at the end that was pushed out of the page still gives a box', () => {
  const boxes = boxesIn(page, picture(HEIGHT, [banner(0, LINE), ...lines(TWENTY.slice(0, -1), LINE), button(240 + LINE)]), 'moved');
  expect(boxes).toHaveLength(2);
  expect(boxes[1]!.y + boxes[1]!.height).toBe(HEIGHT);
});

test('a page in other colours is different almost everywhere', () => {
  const dark = picture(HEIGHT, TWENTY.flatMap((id) => text(id, id * LINE, WHITE)), { background: BLACK });
  expect(differenceOf(page, dark, ONE)).toEqual({ kind: 'most' });
});

test('boxes of a sharp picture are in page pixels and stay inside the picture', () => {
  const corner = (colour: Colour) => ({ x: 200, y: HEIGHT - 30, width: 40, height: 30, colour });
  const before = picture(HEIGHT, [...lines(TWENTY), corner(GREEN)]);
  const now = picture(HEIGHT, [...lines(TWENTY), corner(RED)]);
  const difference = differenceOf(before, now, SHARP);
  if (difference.kind !== 'areas') throw new Error(`It is ${difference.kind}`);
  expect(difference.boxes).toHaveLength(1);
  const [box] = difference.boxes;
  expectAround(box, { x: 100, y: HEIGHT / 2 - 15, width: 20, height: 15 });
  expect(box!.x + box!.width).toBe(WIDTH / 2);
  expect(box!.y + box!.height).toBe(HEIGHT / 2);
});

test('boxes stand in order from top to bottom', () => {
  const now = picture(HEIGHT - LINE, [...lines(TWENTY.filter((id) => id !== 5)), button(240 - LINE, RED), button(400)]);
  const boxes = boxesIn(page, now, 'moved');
  expect(boxes).toHaveLength(3);
  expect(boxes[0]!.width).toBe(WIDTH);
  expectAround(boxes[1], button(240 - LINE));
  expectAround(boxes[2], button(400));
});

test('pictures of different width or sharpness are different almost everywhere', () => {
  expect(differenceOf(page, picture(HEIGHT, lines(TWENTY), { width: WIDTH + 10 }), ONE)).toEqual({ kind: 'most' });
  expect(differenceOf(page, page, { before: 2, now: 1 })).toEqual({ kind: 'most' });
});

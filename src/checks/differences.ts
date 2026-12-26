import { PNG } from 'pngjs';
import type { Box, Difference } from '../core/proof.ts';

/**
 * Chrome does not draw an unchanged page exactly the same each time. A few dots get a slightly different colour.
 * So a small step in colour does not count, and neither do a few dots on their own. Both limits are low, because one changed digit in a small picture is only about ten dots.
 * Those dots are loose. When a small step fills more than half of a square, somebody chose another colour.
 */
const COLOUR_STEP = 4;
const FEWEST_DOTS = 6;
const FAINT_STEP = 2;
const FILLED = 0.5;

/** Changes are collected in squares of this many page pixels, and squares with at most one empty square between them are one area. */
const SQUARE = 8;
const REACH = 2;
/** How high the box is that shows where something was taken out. */
const CUT_HEIGHT = 4;
/** Boxes over more than this part of the page say nothing. */
const MOST = 0.6;
/** Content only counts as moved when that explains a good part of what is different. */
const MOVED_LEAVES = 0.8;
/** For a row that was not in the older picture. */
const NOWHERE = -1;
/** For a row in one colour, which looks like many others. */
const PLAIN = -1;

/** `colours` has one number for each dot, with red, green, blue and alpha in one byte each. */
type Raster = { width: number; height: number; colours: Uint32Array };

function decode(file: Buffer): Raster {
  const { width, height, data } = PNG.sync.read(file);
  return { width, height, colours: new Uint32Array(data.buffer, data.byteOffset, width * height) };
}

const isStep = (one: number, other: number, step: number) =>
  one !== other &&
  (Math.abs((one & 255) - (other & 255)) >= step ||
    Math.abs(((one >>> 8) & 255) - ((other >>> 8) & 255)) >= step ||
    Math.abs(((one >>> 16) & 255) - ((other >>> 16) & 255)) >= step ||
    Math.abs((one >>> 24) - (other >>> 24)) >= step);
const looksDifferent = (one: number, other: number) => isStep(one, other, COLOUR_STEP + 1);

/** One number for each row. The colours are rounded, so most rows keep their number when a few dots differ slightly. */
function rowKeys({ width, height, colours }: Raster): number[] {
  return Array.from({ length: height }, (_, y) => {
    const start = y * width;
    const first = colours[start]! & 0xf0f0f0f0;
    let key = 2166136261;
    let plain = true;
    for (let i = start; i < start + width; i++) {
      const colour = colours[i]! & 0xf0f0f0f0;
      if (colour !== first) plain = false;
      key = Math.imul(key ^ colour, 16777619);
    }
    return plain ? PLAIN : key >>> 0;
  });
}

/** Where each row stands that is in the picture only once. */
function rowsThatStandOnce(keys: number[]): Map<number, number> {
  const once = new Map<number, number>();
  const seen = new Set<number>([PLAIN]);
  keys.forEach((key, y) => {
    if (seen.has(key)) once.delete(key);
    else once.set(key, y);
    seen.add(key);
  });
  return once;
}

type Pair = { old: number; y: number };

/** The most pairs that keep their order, so `old` goes up together with `y`. */
function longestRise(pairs: Pair[]): Pair[] {
  // For each length, the place of the pair with the lowest `old` that ends a chain of that length.
  const ends: number[] = [];
  const previous: (number | undefined)[] = [];
  pairs.forEach(({ old }, i) => {
    let low = 0;
    let high = ends.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (pairs[ends[middle]!]!.old < old) low = middle + 1;
      else high = middle;
    }
    previous[i] = ends[low - 1];
    ends[low] = i;
  });
  const chain: Pair[] = [];
  for (let i = ends.at(-1); i !== undefined; i = previous[i]) chain.push(pairs[i]!);
  return chain.reverse();
}

function anchorsOf(before: Raster, now: Raster): Pair[] {
  const inBefore = rowsThatStandOnce(rowKeys(before));
  const inNow = rowsThatStandOnce(rowKeys(now));
  return longestRise([...inNow].flatMap(([key, y]) => (inBefore.has(key) ? [{ old: inBefore.get(key)!, y }] : [])));
}

function sameRow(before: Raster, old: number, now: Raster, y: number): boolean {
  let different = 0;
  for (let x = 0; x < now.width; x++) {
    if (looksDifferent(before.colours[old * now.width + x]!, now.colours[y * now.width + x]!) && ++different >= FEWEST_DOTS) return false;
  }
  return true;
}

/** `from` has the row of the older picture for each row of the newer one. `cuts` are the rows of the newer picture where something is missing right above. */
type Lines = { from: Int32Array; cuts: number[] };

const inPlace = (before: Raster, now: Raster): Lines => ({
  from: Int32Array.from({ length: now.height }, (_, y) => (y < before.height ? y : NOWHERE)),
  cuts: now.height < before.height ? [now.height] : [],
});

/**
 * Follows the anchors down the page, and between two anchors the rows go on as before.
 * Chrome rounds places to whole dots. So below something that moved, a gap can become one pixel larger or smaller, and that is no change.
 */
function lineUp(before: Raster, now: Raster, dots: number): Lines {
  const from = new Int32Array(now.height).fill(NOWHERE);
  const cuts: number[] = [];
  let next = 0;
  let shift = 0;
  let hasMoved = false;
  const follow = (end: number) => {
    for (; next < end; next++) if (next - shift < before.height) from[next] = next - shift;
  };
  const isRounding = (first: number, end: number) => {
    if (!hasMoved || end - first > dots) return false;
    const below = Math.min(end, before.height - 1);
    for (let row = first; row < end; row++) if (!sameRow(before, row, before, below)) return false;
    return true;
  };
  for (const { old, y } of anchorsOf(before, now)) {
    if (y - old !== shift) {
      const added = Math.max(0, y - old - shift);
      let start = y;
      while (start > next + added && sameRow(before, start - 1 - (y - old), now, start - 1)) start--;
      follow(start - added);
      if (added && hasMoved && added <= dots) from.fill(start - (y - old), next, start);
      if (!added && !isRounding(start - shift, start - (y - old))) cuts.push(start);
      next = start;
      shift = y - old;
      hasMoved = true;
    }
    follow(y + 1);
  }
  follow(now.height);
  const left = before.height - (now.height - shift);
  // A page that is shorter than the window ends in empty rows, and moved content only changes how many there are.
  const isEmptyEnd = () => hasMoved && Array.from({ length: left }, (_, i) => before.height - left + i).every((row) => sameRow(before, row, now, now.height - 1));
  if (left > 0 && !isEmptyEnd() && !isRounding(before.height - left, before.height)) cuts.push(now.height);
  if (hasMoved && left < 0) from.fill(before.height - 1, now.height + left);
  return { from, cuts };
}

/** How many dots are different in each square of the newer picture. */
function countDots(before: Raster, now: Raster, from: Int32Array, square: number) {
  const across = Math.ceil(now.width / square);
  const counts = new Uint32Array(across * Math.ceil(now.height / square));
  const faint = new Uint32Array(counts.length);
  for (let y = 0; y < now.height; y++) {
    const old = from[y]!;
    const row = Math.floor(y / square) * across;
    for (let x = 0; x < now.width; x++) {
      const colour = now.colours[y * now.width + x]!;
      const older = old === NOWHERE ? null : before.colours[old * now.width + x]!;
      if (older === colour) continue;
      if (older === null || looksDifferent(older, colour)) counts[row + Math.floor(x / square)]!++;
      else if (isStep(older, colour, FAINT_STEP)) faint[row + Math.floor(x / square)]!++;
    }
  }
  faint.forEach((dots, i) => {
    if (dots + counts[i]! > square * square * FILLED) counts[i]! += dots;
  });
  return { across, counts };
}

/** One box, in squares, around each group of squares that are close together. */
function groupSquares({ across, counts }: { across: number; counts: Uint32Array }): Box[] {
  const down = counts.length / across;
  const seen = new Uint8Array(counts.length);
  const boxes: Box[] = [];
  counts.forEach((count, first) => {
    if (!count || seen[first]) return;
    seen[first] = 1;
    const group = [first];
    let [left, right, top, bottom, dots] = [across, 0, down, 0, 0];
    // The group grows while the loop goes through it.
    for (const i of group) {
      const x = i % across;
      const y = Math.floor(i / across);
      dots += counts[i]!;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      for (let nearY = Math.max(0, y - REACH); nearY <= Math.min(down - 1, y + REACH); nearY++) {
        for (let nearX = Math.max(0, x - REACH); nearX <= Math.min(across - 1, x + REACH); nearX++) {
          const near = nearY * across + nearX;
          if (!counts[near] || seen[near]) continue;
          seen[near] = 1;
          group.push(near);
        }
      }
    }
    if (dots >= FEWEST_DOTS) boxes.push({ x: left, y: top, width: right - left + 1, height: bottom - top + 1 });
  });
  return boxes;
}

const overlap = (one: Box, other: Box) =>
  one.x < other.x + other.width && other.x < one.x + one.width && one.y < other.y + other.height && other.y < one.y + one.height;

function around(one: Box, other: Box): Box {
  const x = Math.min(one.x, other.x);
  const y = Math.min(one.y, other.y);
  return { x, y, width: Math.max(one.x + one.width, other.x + other.width) - x, height: Math.max(one.y + one.height, other.y + other.height) - y };
}

/** A box around a frame also holds the boxes inside that frame, so those become one. */
function joinOverlapping(boxes: Box[]): Box[] {
  const apart: Box[] = [];
  for (let box of boxes) {
    for (let i = apart.findIndex((other) => overlap(box, other)); i >= 0; i = apart.findIndex((other) => overlap(box, other))) {
      box = around(box, apart.splice(i, 1)[0]!);
    }
    apart.push(box);
  }
  return apart;
}

/** What is different, in page pixels, when each row is compared with the row it came from. */
function boxesOf(before: Raster, now: Raster, { from, cuts }: Lines, dots: number): Box[] {
  const width = now.width / dots;
  const height = now.height / dots;
  const changed = joinOverlapping(groupSquares(countDots(before, now, from, SQUARE * dots))).map((box) => {
    const x = box.x * SQUARE;
    const y = box.y * SQUARE;
    return { x, y, width: Math.min(box.width * SQUARE, width - x), height: Math.min(box.height * SQUARE, height - y) };
  });
  const near = SQUARE * REACH;
  const thin = cuts
    .map((row) => ({ x: 0, y: Math.max(0, Math.min(row / dots - CUT_HEIGHT / 2, height - CUT_HEIGHT)), width, height: Math.min(CUT_HEIGHT, height) }))
    // Text that became shorter already has a box right there.
    .filter((cut) => !changed.some((box) => overlap(cut, { ...box, y: box.y - near, height: box.height + 2 * near })));
  return [...changed, ...thin].sort((one, other) => one.y - other.y || one.x - other.x);
}

/** What is different between two pictures of the same page. The files are PNG, and `dots` says how many dots each has for one pixel of the page. */
export function differenceOf(before: Buffer, now: Buffer, dots: { before: 1 | 2; now: 1 | 2 }): Difference {
  // Chrome draws all text differently at another sharpness, so a comparison would find changes that nobody made.
  if (dots.before !== dots.now) return { kind: 'most' };
  if (before.equals(now)) return { kind: 'same' };
  const older = decode(before);
  const newer = decode(now);
  if (older.width !== newer.width) return { kind: 'most' };

  const still = boxesOf(older, newer, inPlace(older, newer), dots.now);
  if (!still.length) return older.colours.every((colour, i) => colour === newer.colours[i]) ? { kind: 'same' } : { kind: 'same', faint: true };
  const linedUp = boxesOf(older, newer, lineUp(older, newer, dots.now), dots.now);
  const cover = (boxes: Box[]) => boxes.reduce((sum, { width, height }) => sum + width * height, 0) / ((newer.width * newer.height) / dots.now ** 2);
  const moved = cover(linedUp) < cover(still) * MOVED_LEAVES;
  const boxes = moved ? linedUp : still;
  return cover(boxes) > MOST ? { kind: 'most' } : { kind: moved ? 'moved' : 'areas', boxes };
}

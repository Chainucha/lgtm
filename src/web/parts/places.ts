import { type Box, columnsOf, type Drawn, layOut, pathOf, type Spaces } from '../graph/layout.ts';
import type { Arrow } from './graph.ts';

/** `across`: from left to right, as wide as the room. `down`: from top to bottom, where that is too narrow. */
export type Room = { form: 'across' | 'down'; width: number; columns: Map<number, number>; widths: Map<number, number> };
export type Places = { cards: Map<number, { x: number; y: number }>; lines: Drawn<Arrow>[]; bottom: number; whole: Spot | null; key: Spot | null };
type Spot = { x: number; y: number; width: number };

/** A card from left to right, and a card beside another from top to bottom. */
const LEAST = { across: 196, down: 130 };
/** A card, and the whole drawing from top to bottom. */
const WIDEST = { across: 344, down: 640 };
/** Below the cards of a column stands what belongs to no part. */
const BELOW = 32;
const KEY_WIDTH = 560;
const RADIUS = 12;
/** `port` is where an arrow meets a card: beside its first line. */
const PORT = 32;
const ACROSS: Spaces = { pad: 0, head: 0, gap: 30, pass: 24, between: 72, firstTrack: 24, track: 8, apart: 16, ends: 'below', wish: 'highest' };
const DOWN: Spaces = { pad: 0, head: 0, gap: 14, pass: 10, between: 38, firstTrack: 14, track: 8, apart: 14, ends: 'around', wish: 'none' };

const lastOf = (columns: Map<number, number>) => Math.max(0, ...columns.values());

function across(ids: number[], arrows: Arrow[], width: number): Room | null {
  const columns = columnsOf(ids, arrows);
  const count = lastOf(columns) + 1;
  const card = Math.min(WIDEST.across, (width - ACROSS.between * (count - 1)) / count);
  return card < LEAST.across ? null : { form: 'across', width: card * count + ACROSS.between * (count - 1), columns, widths: new Map(ids.map((id) => [id, card])) };
}

/** The cards of a row share its width with the lines that pass it. */
function down(ids: number[], arrows: Arrow[], width: number, most: number): Room {
  const columns = columnsOf(ids, arrows, most);
  const cardIn = (row: number) => {
    const cards = ids.filter((id) => columns.get(id) === row).length;
    const lines = arrows.filter(({ from, to }) => columns.get(from)! < row && row < columns.get(to)!).length;
    return (width - DOWN.gap * (cards + lines - 1) - DOWN.pass * lines) / cards;
  };
  const widths = new Map(ids.map((id) => [id, cardIn(columns.get(id)!)]));
  return most > 1 && Math.min(...widths.values()) < LEAST.down ? down(ids, arrows, width, most - 1) : { form: 'down', width, columns, widths };
}

/** Without arrows there is no order to show, so the cards fill rows, all of the same width. */
function rows(ids: number[], width: number): Room {
  const most = Math.min(ids.length, Math.max(1, Math.floor(width / 300)), 4);
  const room = Math.min(width, most * WIDEST.across);
  return { form: 'down', width: room, columns: columnsOf(ids, [], most), widths: new Map(ids.map((id) => [id, (room - DOWN.gap * (most - 1)) / most])) };
}

/** How wide each card is. */
export function roomFor(ids: number[], arrows: Arrow[], width: number): Room {
  if (!arrows.length) return rows(ids, width);
  return across(ids, arrows, width) ?? down(ids, arrows, Math.min(width, WIDEST.down), 2);
}

/** Where everything stands, once the page knows how high each card is. `heights` has the cards by their number. */
export function placeParts({ form, width, columns, widths }: Room, arrows: Arrow[], heights: ReadonlyMap<string, number>): Places {
  const high = (key: string) => heights.get(key) ?? 0;
  const ids = [...widths.keys()];
  if (form === 'down') {
    // The same drawing on its side: its columns are the rows, and how high a card is counts as its width.
    const boxes = ids.map((id): Box => ({ id, lane: '', width: high(`${id}`), height: widths.get(id)!, port: widths.get(id)! / 2 }));
    const { cards, lines, right } = layOut(boxes, arrows, DOWN, columns);
    const turned = lines.map((line) => {
      const points = line.points.map(({ x, y }) => ({ x: y, y: x }));
      return { ...line, points, path: pathOf(points, RADIUS) };
    });
    return { cards: new Map([...cards].map(([id, { x, y }]) => [id, { x: y, y: x }])), lines: turned, bottom: right, whole: null, key: null };
  }
  const boxes = ids.map((id): Box => ({ id, lane: '', width: widths.get(id)!, height: high(`${id}`), port: PORT }));
  const { cards, lines, right } = layOut(boxes, arrows, ACROSS, columns);
  const card = widths.get(ids[0]!)!;
  const count = lastOf(columns) + 1;
  const endOf = (from: number, to = count - 1) => Math.max(0, ...[...cards].filter(([, { column }]) => from <= column && column <= to).map(([id, { y }]) => y + high(`${id}`)));

  const whole = high('whole') ? { x: 0, y: endOf(0, 0) + BELOW, width: card } : null;
  const end = Math.max(endOf(0), whole ? whole.y + high('whole') : 0, ...lines.flatMap(({ points }) => points.map(({ y }) => y)));
  // The legend stands below the last cards when they leave enough room for it, and otherwise below everything.
  const xOf = (column: number) => Math.min(...[...cards.values()].filter((one) => one.column === column).map(({ x }) => x));
  const first = Array.from({ length: count - 1 }, (_, i) => count - 1 - i).find((column) => right - xOf(column) >= KEY_WIDTH);
  const free = first === undefined ? end : Math.max(endOf(first), ...lines.flatMap(({ points }) => points.filter(({ x }) => x > xOf(first)).map(({ y }) => y)));
  const x = first === undefined ? 0 : xOf(first);
  const key = { x, y: Math.max(free + BELOW, first === undefined ? 0 : end - high('key')), width: (first === undefined ? Math.max(right, width) : right) - x };
  return { cards, lines: lines.map((line) => ({ ...line, path: pathOf(line.points, RADIUS) })), bottom: Math.max(end, key.y + high('key')), whole, key };
}

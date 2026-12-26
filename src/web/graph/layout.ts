import type { TaskLine } from '../api.ts';
import { type Graph, type Link, reach } from './links.ts';

export const NODE = { width: 288, height: 104 };
export const HEAD = 52;
const LANE_GAP = 24;
const NUDGE = 8;
const RADIUS = 8;

type Spot = { x: number; y: number };
type Ends = Pick<Link, 'from' | 'to'>;
/** A card. Its lines leave and arrive at `port`, from its top. */
export type Box = { id: number; lane: string; width: number; height: number; port: number };
export type Spaces = {
  pad: number;
  /** The room for the name of a lane. */
  head: number;
  /** Between two cards of a column. */
  gap: number;
  /** The free row in which a line passes a column. */
  pass: number;
  /** The least room between two columns, and where the lines in it turn: the first one, and how far apart the others are. */
  between: number;
  firstTrack: number;
  track: number;
  /** Arrow ends at one card stand this far apart, so a solid line can't cover a dashed one. The first is at the port when `ends` is 'below'. */
  apart: number;
  ends: 'around' | 'below';
  /** Where a card would like to be: in the middle of what it comes after, beside the highest of them, or as near to the top as it can. */
  wish: 'middle' | 'highest' | 'none';
};
export type Drawn<L> = L & { points: Spot[]; path: string };
export type Layout<L> = { lanes: (Spot & { name: string; width: number; height: number })[]; cards: Map<number, Spot & { column: number }>; lines: Drawn<L>[]; right: number; bottom: number };

export type GraphLane = Layout<Link>['lanes'][number] & { tasks: TaskLine[] };
export type Line = Drawn<Link>;
export type GraphLayout = Omit<Layout<Link>, 'lanes'> & { lanes: GraphLane[] };

/** A card, or the place where a line passes a column. */
type Cell = { key: string; card: number | null; column: number; lane: string; before: string[]; width: number; height: number; port: number; order: number; y: number };

const portOf = ({ y, port }: Cell) => y + port;
const average = (all: number[]) => all.reduce((sum, one) => sum + one, 0) / all.length;

/** The column of each card: one after the last card it comes after. A column that has `most` cards sends the next one further on. */
export function columnsOf(ids: number[], links: Ends[], most = Infinity): Map<number, number> {
  const columnOf = new Map<number, number>();
  const taken: number[] = [];
  const column = (id: number): number => {
    if (!columnOf.has(id)) {
      let at = Math.max(-1, ...links.filter(({ to }) => to === id).map(({ from }) => column(from))) + 1;
      while ((taken[at] ?? 0) >= most) at++;
      taken[at] = (taken[at] ?? 0) + 1;
      columnOf.set(id, at);
    }
    return columnOf.get(id)!;
  };
  ids.forEach(column);
  return columnOf;
}

const TASKS: Spaces = { pad: 16, head: HEAD, gap: 16, pass: 24, between: 72, firstTrack: 24, track: 10, apart: 12, ends: 'around', wish: 'middle' };

/** Status never changes a place. Only a new or removed task or link does. */
export function layOutGraph({ tasks, links }: Graph): GraphLayout {
  const layout = layOut(tasks.map(({ id, project }) => ({ id, lane: project, ...NODE, port: NODE.height / 2 })), links, TASKS);
  return { ...layout, lanes: layout.lanes.map((lane) => ({ ...lane, tasks: tasks.filter(({ project }) => project === lane.name) })) };
}

/** Cards in columns, from left to right in the order of the links, with lines that never lie on a card or on each other. */
export function layOut<L extends Ends>(boxes: Box[], links: L[], spaces: Spaces, columnOf = columnsOf(boxes.map(({ id }) => id), links)): Layout<L> {
  const { pad, head, gap: between, pass, firstTrack, track, apart, ends, wish: wanted } = spaces;
  const chainOf = (id: number) => Math.min(id, ...reach(both(links), id, 'after'));

  const cells = new Map<string, Cell>();
  for (const { id, ...box } of boxes) cells.set(`${id}`, { ...box, key: `${id}`, card: id, column: columnOf.get(id)!, before: [], order: chainOf(id) * 1e6 + id, y: 0 });
  // A link that skips columns gets a free row in each of them, so no line goes behind a card.
  const hops = links.map((link) => {
    const [from, to] = [cells.get(`${link.from}`)!, cells.get(`${link.to}`)!];
    const way = [from];
    for (let at = from.column + 1; at < to.column; at++) {
      const row: Cell = { key: `${link.from}-${link.to}@${at}`, card: null, column: at, lane: to.lane, before: [way.at(-1)!.key], width: 0, height: pass, port: pass / 2, order: to.order, y: 0 };
      cells.set(row.key, row);
      way.push(row);
    }
    to.before.push(way.at(-1)!.key);
    return { link, way: [...way, to] };
  });

  const columns = Math.max(...[...cells.values()].map((cell) => cell.column + 1));
  const names = [...new Set(boxes.map(({ lane }) => lane))].sort((a, b) => a.localeCompare(b));

  const widths = Array.from({ length: columns }, (_, at) => Math.max(...[...cells.values()].filter(({ column }) => column === at).map(({ width }) => width)));

  // Gaps between columns: every card whose lines pass one gets its own track.
  const sourcesIn = (gap: number) => [...new Set(hops.flatMap(({ link, way }) => (way.some((cell, i) => cell.column === gap && way[i + 1]) ? [link.from] : [])))];
  const gapWidth = (gap: number) => Math.max(spaces.between, firstTrack * 2 + track * (sourcesIn(gap).length - 1));
  const left = [pad];
  for (let i = 1; i < columns; i++) left[i] = left[i - 1]! + widths[i - 1]! + gapWidth(i - 1);
  const right = left[columns - 1]! + widths[columns - 1]! + pad;

  const lanes: Layout<L>['lanes'] = [];
  const cards: Layout<L>['cards'] = new Map();
  let top = 0;
  for (const name of names) {
    const own = [...cells.values()].filter(({ lane }) => lane === name);
    let bottom = top + head;
    const start = bottom;
    for (let at = 0; at < columns; at++) {
      const beforeIn = (cell: Cell) => cell.before.map((key) => cells.get(key)!).filter(({ lane }) => lane === name);
      const row = (cell: Cell) => (beforeIn(cell).length ? average(beforeIn(cell).map(portOf)) : null);
      const wishOf = (cell: Cell) => (wanted === 'middle' ? row(cell) : wanted === 'highest' && beforeIn(cell).length ? Math.min(...beforeIn(cell).map(portOf)) : null);
      const here = own.filter((cell) => cell.column === at).sort((a, b) => (row(a) ?? Infinity) - (row(b) ?? Infinity) || a.order - b.order || 0);
      let free = start;
      for (const cell of here) {
        const wish = wishOf(cell);
        cell.y = Math.max(free, wish === null ? free : wish - cell.port);
        free = cell.y + cell.height + between;
        bottom = Math.max(bottom, free);
        if (cell.card !== null) cards.set(cell.card, { x: left[at]!, y: cell.y, column: at });
      }
    }
    const height = bottom - between + pad - top;
    lanes.push({ name, x: 0, y: top, width: right, height });
    top += height + LANE_GAP;
  }

  // Where each line arrives. The ones that come from higher up arrive higher up.
  const arrive = new Map<string, number>();
  for (const cell of cells.values()) {
    const into = hops.flatMap(({ link, way }) => way.flatMap((one, i) => (one === cell && i > 0 ? [{ link, from: portOf(way[i - 1]!) }] : []))).sort((a, b) => a.from - b.from || a.link.from - b.link.from);
    into.forEach(({ link }, i) => arrive.set(`${link.from}-${link.to}>${cell.key}`, portOf(cell) + (ends === 'below' ? i : i - (into.length - 1) / 2) * apart));
  }
  const trackAt = new Map<string, number>();
  for (let gap = 0; gap < columns - 1; gap++) {
    const legs = hops.flatMap(({ link, way }) => way.flatMap((cell, i) => (cell.column === gap && way[i + 1] ? [{ source: link.from, leaves: portOf(cell), to: `${link.from}-${link.to}>${way[i + 1]!.key}` }] : [])));
    // A line that arrives at the height where another one leaves must turn after it, or they lie on each other.
    const mustWaitFor = (p: number, q: number) => p !== q && legs.some((a) => a.source === p && legs.some((b) => b.source === q && Math.abs(arrive.get(a.to)! - b.leaves) < 2));
    let open = [...sourcesIn(gap)].sort((a, b) => a - b);
    const placed: number[] = [];
    while (open.length) {
      const next = open.find((p) => !open.some((q) => mustWaitFor(p, q)));
      const one = next ?? open[0]!;
      if (next === undefined) for (const { source, to } of legs) if (source === one) arrive.set(to, arrive.get(to)! + NUDGE);
      placed.push(one);
      open = open.filter((other) => other !== one);
    }
    placed.forEach((source, i) => trackAt.set(`${gap} ${source}`, left[gap]! + widths[gap]! + firstTrack + i * track));
  }

  const lines = hops.map(({ link, way }): Drawn<L> => {
    const points: Spot[] = [{ x: left[way[0]!.column]! + way[0]!.width, y: portOf(way[0]!) }];
    way.slice(1).forEach((cell) => {
      const from = points.at(-1)!;
      const y = arrive.get(`${link.from}-${link.to}>${cell.key}`)!;
      if (Math.abs(from.y - y) > 0.5) {
        const x = trackAt.get(`${cell.column - 1} ${link.from}`)!;
        points.push({ x, y: from.y }, { x, y });
      }
      points.push({ x: left[cell.column]!, y });
      if (cell.card === null) points.push({ x: left[cell.column]! + widths[cell.column]!, y });
    });
    return { ...link, points, path: pathOf(points) };
  });
  return { lanes, cards, lines, right, bottom: Math.max(0, top - LANE_GAP) };
}

const both = (links: Ends[]): Ends[] => [...links, ...links.map(({ from, to }) => ({ from: to, to: from }))];

/** Straight lines with round corners. */
export function pathOf(points: Spot[], radius = RADIUS): string {
  const [first, ...rest] = points;
  let path = `M${first!.x} ${first!.y}`;
  rest.forEach((point, i) => {
    const next = rest[i + 1];
    const last = points[i]!;
    if (!next || (last.x === point.x) === (point.x === next.x)) return void (path += `L${point.x} ${point.y}`);
    const near = (to: Spot) => {
      const length = Math.hypot(to.x - point.x, to.y - point.y);
      const r = Math.min(radius, length / 2) / length;
      return `${point.x + (to.x - point.x) * r} ${point.y + (to.y - point.y) * r}`;
    };
    path += `L${near(last)}Q${point.x} ${point.y} ${near(next)}`;
  });
  return path;
}

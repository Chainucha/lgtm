import type { TaskLine } from '../api.ts';
import { type Graph, type Link, reach } from './links.ts';

export const NODE = { width: 288, height: 128 };
export const SINGLE = { width: 288, height: 86 };
export const HEAD = 52;
export const LABEL = 32;
const PAD = 16;
const GAP = 16;
const LANE_GAP = 24;
/** The free row in which a line passes a column. */
const PASS = 24;
const TRACK = 10;
const FIRST_TRACK = 24;
/** Arrow ends at one card stand this far apart, so a solid line can't cover a dashed one. */
const ENDS = 12;
const NUDGE = 8;
const RADIUS = 8;
const MIN_COLUMNS = 3;
export const SINGLES_SHOWN = 6;

type Spot = { x: number; y: number };
export type GraphLane = Spot & { name: string; width: number; height: number; tasks: TaskLine[]; hidden: number; canFold: boolean; singlesAt: number | null };
export type Line = Link & { points: Spot[]; path: string };
export type GraphLayout = { lanes: GraphLane[]; cards: Map<number, Spot & { single: boolean; column: number }>; lines: Line[]; right: number; bottom: number };

/** A card, or the place where a line passes a column. */
type Cell = { key: string; task: number | null; column: number; lane: string; before: string[]; height: number; order: number; y: number };

const middle = ({ y, height }: Cell) => y + height / 2;
const average = (all: number[]) => all.reduce((sum, one) => sum + one, 0) / all.length;

/** Status never changes a place. Only a new or removed task or link does. */
export function layOutGraph({ tasks, links }: Graph, unfolded: ReadonlySet<string> = new Set()): GraphLayout {
  const linked = new Set(links.flatMap(({ from, to }) => [from, to]));
  const columnOf = new Map<number, number>();
  const column = (id: number): number => {
    if (!columnOf.has(id)) columnOf.set(id, Math.max(-1, ...links.filter(({ to }) => to === id).map(({ from }) => column(from))) + 1);
    return columnOf.get(id)!;
  };
  const chainOf = (id: number) => Math.min(id, ...reach(both(links), id, 'after'));

  const cells = new Map<string, Cell>();
  for (const { id, project } of tasks) if (linked.has(id)) cells.set(`${id}`, { key: `${id}`, task: id, column: column(id), lane: project, before: [], height: NODE.height, order: chainOf(id) * 1e6 + id, y: 0 });
  // A link that skips columns gets a free row in each of them, so no line goes behind a card.
  const hops = links.map((link) => {
    const [from, to] = [cells.get(`${link.from}`)!, cells.get(`${link.to}`)!];
    const way = [from];
    for (let at = from.column + 1; at < to.column; at++) {
      const pass: Cell = { key: `${link.from}-${link.to}@${at}`, task: null, column: at, lane: to.lane, before: [way.at(-1)!.key], height: PASS, order: to.order, y: 0 };
      cells.set(pass.key, pass);
      way.push(pass);
    }
    to.before.push(way.at(-1)!.key);
    return { link, way: [...way, to] };
  });

  const columns = Math.max(MIN_COLUMNS, ...[...cells.values()].map((cell) => cell.column + 1));
  const names = [...new Set(tasks.map(({ project }) => project))].sort((a, b) => a.localeCompare(b));

  // Gaps between columns: every task whose lines pass one gets its own track.
  const sourcesIn = (gap: number) => [...new Set(hops.flatMap(({ link, way }) => (way.some((cell, i) => cell.column === gap && way[i + 1]) ? [link.from] : [])))];
  const gapWidth = (gap: number) => Math.max(72, FIRST_TRACK * 2 + TRACK * (sourcesIn(gap).length - 1));
  const left = [PAD];
  for (let i = 1; i < columns; i++) left[i] = left[i - 1]! + NODE.width + gapWidth(i - 1);
  const right = left[columns - 1]! + NODE.width + PAD;

  const lanes: GraphLane[] = [];
  const cards: GraphLayout['cards'] = new Map();
  let top = 0;
  for (const name of names) {
    const own = [...cells.values()].filter(({ lane }) => lane === name);
    let bottom = top + HEAD;
    const start = bottom;
    for (let at = 0; at < columns; at++) {
      const beforeIn = (cell: Cell) => cell.before.map((key) => cells.get(key)!).filter(({ lane }) => lane === name);
      const row = (cell: Cell) => (beforeIn(cell).length ? average(beforeIn(cell).map(middle)) : null);
      const here = own.filter((cell) => cell.column === at).sort((a, b) => (row(a) ?? Infinity) - (row(b) ?? Infinity) || a.order - b.order || 0);
      let free = start;
      for (const cell of here) {
        const wish = row(cell);
        cell.y = Math.max(free, wish === null ? free : wish - cell.height / 2);
        free = cell.y + cell.height + GAP;
        bottom = Math.max(bottom, free);
        if (cell.task !== null) cards.set(cell.task, { x: left[at]!, y: cell.y, single: false, column: at });
      }
    }
    const all = tasks.filter(({ project }) => project === name);
    const singles = all.filter(({ id }) => !linked.has(id));
    const shown = unfolded.has(name) ? singles : singles.filter(({ alert }, i) => i < SINGLES_SHOWN || alert !== 'grey');
    const singlesAt = shown.length && bottom > start ? bottom : null;
    if (singlesAt !== null) bottom += LABEL;
    // In the same columns as the chains, so lines between projects pass beside them.
    shown.forEach(({ id }, i) => cards.set(id, { x: left[i % MIN_COLUMNS]!, y: bottom + Math.floor(i / MIN_COLUMNS) * (SINGLE.height + GAP), single: true, column: i % MIN_COLUMNS }));
    bottom += Math.ceil(shown.length / MIN_COLUMNS) * (SINGLE.height + GAP);
    const height = bottom - GAP + PAD - top;
    lanes.push({ name, x: 0, y: top, width: right, height, tasks: all, hidden: singles.length - shown.length, canFold: singles.length > SINGLES_SHOWN, singlesAt: singlesAt === null ? null : singlesAt - top });
    top += height + LANE_GAP;
  }

  // Where each line arrives. The ones that come from higher up arrive higher up.
  const arrive = new Map<string, number>();
  for (const cell of cells.values()) {
    const into = hops.flatMap(({ link, way }) => way.flatMap((one, i) => (one === cell && i > 0 ? [{ link, from: middle(way[i - 1]!) }] : []))).sort((a, b) => a.from - b.from || a.link.from - b.link.from);
    into.forEach(({ link }, i) => arrive.set(`${link.from}-${link.to}>${cell.key}`, middle(cell) + (i - (into.length - 1) / 2) * ENDS));
  }
  const trackAt = new Map<string, number>();
  for (let gap = 0; gap < columns - 1; gap++) {
    const legs = hops.flatMap(({ link, way }) => way.flatMap((cell, i) => (cell.column === gap && way[i + 1] ? [{ source: link.from, leaves: middle(cell), to: `${link.from}-${link.to}>${way[i + 1]!.key}` }] : [])));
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
    placed.forEach((source, i) => trackAt.set(`${gap} ${source}`, left[gap]! + NODE.width + FIRST_TRACK + i * TRACK));
  }

  const lines = hops.map(({ link, way }): Line => {
    const points: Spot[] = [{ x: left[way[0]!.column]! + NODE.width, y: middle(way[0]!) }];
    way.slice(1).forEach((cell) => {
      const from = points.at(-1)!;
      const y = arrive.get(`${link.from}-${link.to}>${cell.key}`)!;
      if (Math.abs(from.y - y) > 0.5) {
        const x = trackAt.get(`${cell.column - 1} ${link.from}`)!;
        points.push({ x, y: from.y }, { x, y });
      }
      points.push({ x: left[cell.column]!, y });
      if (cell.task === null) {
        const after = { x: left[cell.column]! + NODE.width, y };
        points.push(after);
      }
    });
    return { ...link, points, path: pathOf(points) };
  });
  return { lanes, cards, lines, right, bottom: Math.max(0, top - LANE_GAP) };
}

const both = (links: Link[]): Link[] => [...links, ...links.map((link) => ({ ...link, from: link.to, to: link.from }))];

/** Straight lines with round corners. */
function pathOf(points: Spot[]): string {
  const [first, ...rest] = points;
  let path = `M${first!.x} ${first!.y}`;
  rest.forEach((point, i) => {
    const next = rest[i + 1];
    const last = points[i]!;
    if (!next || (last.x === point.x) === (point.x === next.x)) return void (path += `L${point.x} ${point.y}`);
    const near = (to: Spot) => {
      const length = Math.hypot(to.x - point.x, to.y - point.y);
      const r = Math.min(RADIUS, length / 2) / length;
      return `${point.x + (to.x - point.x) * r} ${point.y + (to.y - point.y) * r}`;
    };
    path += `L${near(last)}Q${point.x} ${point.y} ${near(next)}`;
  });
  return path;
}

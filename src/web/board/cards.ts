import type { BoardView } from '../../store/board.ts';
import type { Alert } from '../../core/alert.ts';
import { type Groups, type Item, keepOrder, lineOf, titleOf } from '../work.ts';

/** How much a card stands out. `old` is work that ended or that nobody touched lately. */
export type Group = 'needsYou' | 'finished' | 'working' | 'older';
export type Card = { key: string; item: Item; group: Group; alert: Alert; status: string; title: string; about: string };
export type Lane = { key: string; name: string; note: string; cards: Card[]; hidden: number; canFold: boolean };

const GROUPS: Group[] = ['needsYou', 'finished', 'working', 'older'];
const STAGES = ['Needs you', 'Finished, not looked at yet', 'Working', 'Code review', 'Waiting', 'Older'];
export const NO_TEAM = 'No team';
const NO_PROJECT = 'No project';
/** A lane shows this much older work until you ask for the rest. */
export const OLDER_SHOWN = 3;

const provenOf = (proven: number | null, all: number) => (proven === null ? '' : `${proven} of ${all} decisions proven`);

function read(item: Item, group: Group): Card {
  const base = { key: item.key, item, group };
  if (item.kind === 'session') {
    const { label, text } = lineOf(item.session);
    const status = { waiting: 'Waits for you', working: 'Working', finished: 'Finished, not looked at yet', stopped: 'Stopped halfway', idle: 'Looked at' }[item.session.state];
    const hidden = !item.session.title && !item.session.asked;
    return {
      ...base,
      alert: item.session.state === 'waiting' ? 'amber' : 'grey',
      status,
      title: hidden ? 'A chat outside your projects' : titleOf(item.session),
      about: item.session.state === 'working' && text ? `${label}: ${text}` : text,
    };
  }
  const { task, session } = item;
  const asks = task.open && session?.state === 'waiting' && task.alert === 'grey';
  const proof = provenOf(task.proven, task.decisions);
  if (asks) return { ...base, alert: 'amber', status: 'Waits for you in Orca', title: task.title, about: task.now };
  const status = () => {
    if (task.alert === 'red') return task.state === 'needs-you' ? 'Stopped' : 'Gone silent';
    if (task.state === 'your-turn') return 'Ready for you';
    if (task.state === 'done') return task.alert === 'amber' ? 'Ready to merge' : 'Done';
    if (task.alert === 'amber') return 'Waits for you in Orca';
    return { running: 'Working', ready: 'Waiting', paused: 'Waiting', abandoned: 'Abandoned', 'needs-you': 'Stopped' }[task.state];
  };
  return { ...base, alert: task.alert, status: status(), title: task.title, about: task.state === 'your-turn' && proof ? proof : task.now };
}

export const cardsOf = (groups: Groups): Card[] => GROUPS.flatMap((group) => groups[group].map((item) => read(item, group)));

function stageOf({ item, group }: Card): string {
  if (group === 'needsYou') return STAGES[0]!;
  if (group === 'finished') return STAGES[1]!;
  if (group === 'older') return STAGES[5]!;
  if (item.kind === 'session') return STAGES[2]!;
  if (item.task.state !== 'running') return STAGES[4]!;
  return item.task.steps.some(({ who, state }) => who === 'you' && state === 'past') ? STAGES[3]! : STAGES[2]!;
}

const laneOf = (card: Card, view: BoardView) => {
  if (view === 'overall') return stageOf(card);
  if (view === 'project') return card.item.project;
  return card.item.kind === 'task' ? card.item.task.team : NO_TEAM;
};

function noteOf(cards: Card[]): string {
  const needs = cards.filter(({ group }) => group === 'needsYou').length;
  if (needs) return needs === 1 ? '1 needs you' : `${needs} need you`;
  const working = cards.filter(({ group }) => group === 'working').length;
  return working ? `${working} at work` : 'Quiet';
}

/** Lanes and cards stay in the same order while nothing happens, so you find them by place. */
export function lanesOf(cards: Card[], view: BoardView, unfolded: ReadonlySet<string>): Lane[] {
  const byLane = Map.groupBy(cards, (card) => laneOf(card, view));
  const lanes = [...byLane].map(([name, all]): Lane => {
    const sorted = [...all].sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || (a.group === 'older' ? b.item.at - a.item.at : a.key.localeCompare(b.key, 'en', { numeric: true })));
    const older = sorted.filter(({ group }) => group === 'older').length;
    const canFold = older > OLDER_SHOWN;
    const hidden = canFold && !unfolded.has(name) ? older - OLDER_SHOWN : 0;
    return { key: name, name, note: view === 'overall' ? String(all.length) : noteOf(all), cards: sorted.slice(0, sorted.length - hidden), hidden, canFold };
  });
  if (view === 'overall') return lanes.sort((a, b) => STAGES.indexOf(a.name) - STAGES.indexOf(b.name));
  const last = (name: string) => Number(name === NO_TEAM || name === NO_PROJECT);
  const quiet = (name: string) => Number(byLane.get(name)!.every(({ group }) => group === 'older'));
  return lanes.sort((a, b) => last(a.name) - last(b.name) || quiet(a.name) - quiet(b.name) || a.name.localeCompare(b.name));
}

/** While you point at the board, cards keep their place in the lane. A click must hit what you see. */
export function keepLanes(shown: Lane[], next: Lane[]): Lane[] {
  return keepOrder(shown, next).map((lane) => {
    const before = shown.find(({ key }) => key === lane.key);
    return before ? { ...lane, cards: keepOrder(before.cards, lane.cards) } : lane;
  });
}

export const CARD = { width: 320, height: 188 };
export const NOTE = { width: 260, height: 170 };
const GAP = 16;
const PAD = 20;
const HEAD = 60;
const LANE_GAP = 40;
/** The board area of a normal screen is about this much wider than high. */
const SHAPE = 1.5;

type Spot = { x: number; y: number };
export type Layout = { lanes: Map<string, Spot & { width: number; height: number }>; cards: Map<string, Spot>; right: number; bottom: number };

const columnsFor = (cards: number) => (cards <= 1 ? 1 : cards <= 4 ? 2 : cards <= 9 ? 3 : 4);

/** Lanes side by side in rows, in the shape that fills a screen best, so cards are as big as they can be. */
export function layOut(lanes: Lane[]): Layout {
  const widest = laneSize(4 * 4).width;
  const tries = [1, 2, 3, 4].map((n) => inRows(lanes, n * (widest + LANE_GAP) - LANE_GAP));
  const size = ({ right, bottom }: Layout) => Math.max(right, bottom * SHAPE);
  return tries.reduce((best, one) => (size(one) < size(best) ? one : best));
}

function laneSize(cards: number) {
  const columns = columnsFor(cards);
  const rows = Math.ceil(cards / columns);
  return { columns, width: PAD * 2 + columns * CARD.width + (columns - 1) * GAP, height: HEAD + rows * CARD.height + (rows - 1) * GAP + PAD };
}

function inRows(lanes: Lane[], rowWidth: number): Layout {
  const layout: Layout = { lanes: new Map(), cards: new Map(), right: 0, bottom: 0 };
  let x = 0;
  let y = 0;
  let rowHeight = 0;
  for (const { key, cards } of lanes) {
    const { columns, width, height } = laneSize(cards.length);
    if (x > 0 && x + width > rowWidth) {
      x = 0;
      y += rowHeight + LANE_GAP;
      rowHeight = 0;
    }
    layout.lanes.set(key, { x, y, width, height });
    cards.forEach((card, i) => {
      layout.cards.set(card.key, { x: x + PAD + (i % columns) * (CARD.width + GAP), y: y + HEAD + Math.floor(i / columns) * (CARD.height + GAP) });
    });
    x += width + LANE_GAP;
    rowHeight = Math.max(rowHeight, height);
    layout.right = Math.max(layout.right, x - LANE_GAP);
    layout.bottom = Math.max(layout.bottom, y + height);
  }
  return layout;
}

export type Level = 'far' | 'middle' | 'close';
export const ZOOM: Record<Level, number> = { far: 0.55, middle: 1, close: 1.6 };
/** A card shows more when you come closer. Its size stays the same, so nothing moves. */
export const levelAt = (zoom: number): Level => (zoom < 0.7 ? 'far' : zoom < 1.3 ? 'middle' : 'close');

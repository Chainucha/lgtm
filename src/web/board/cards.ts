import type { BoardView } from '../../store/board.ts';
import type { Alert } from '../../core/alert.ts';
import type { SessionLine, TaskLine } from '../api.ts';
import { helpersAtWork } from '../agents/helpers.ts';
import { waitingOf } from '../graph/links.ts';
import { MAIN } from '../../core/loop.ts';
import { roundTitle } from '../../core/rounds.ts';
import { count, timeOf } from '../words.ts';
import { attemptsLine, canShow, chatsOf, contestIn, type Groups, type Item, keepOrder, lineOf, PRIVATE, titleOf } from '../work.ts';

/** How much a card stands out. `old` is work that ended or that nobody touched lately. */
export type Group = 'needsYou' | 'finished' | 'working' | 'older';
export type Mark = 'ready' | 'asks' | 'merge' | 'stopped' | 'silent' | 'working' | 'waiting' | 'finished' | 'halfway' | 'done';
/**
 * `why` is the reason why it waits for other tasks, and `about` then says for which ones too.
 * `small` is how it is drawn. While you point at the board it can differ from the group, so nothing jumps.
 */
export type Card = { key: string; item: Item; group: Group; alert: Alert; mark: Mark; status: string; short?: string; title: string; about: string; why?: string; small: boolean };
/** `note` is for people who hear the page. The frames and the count beside Work show the same. */
export type Lane = { key: string; name: string; note: string; cards: Card[]; hidden: number; canFold: boolean };

const GROUPS: Group[] = ['needsYou', 'finished', 'working', 'older'];
export const NO_TEAM = 'No team';
const NO_PROJECT = 'No project';
/** A lane shows this much older work until you ask for the rest. */
export const OLDER_SHOWN = 3;

/** How much of a review is left for you. What a test proved needs no look at a picture. */
function eyesOf({ proven, decisions }: TaskLine): string {
  if (!decisions) return 'No decisions were written down';
  const left = decisions - (proven ?? 0);
  if (!left) return decisions === 1 ? 'Its decision is proven' : `All ${decisions} decisions are proven`;
  return decisions === 1 ? 'Its decision needs your eyes' : `${left} of ${decisions} decisions ${left === 1 ? 'needs' : 'need'} your eyes`;
}

const CHAT = {
  waiting: ['asks', 'Waits in the terminal'],
  working: ['working', 'Working'],
  finished: ['finished', 'Finished, not looked at yet'],
  stopped: ['halfway', 'Stopped halfway'],
  idle: ['done', 'Looked at'],
} as const;
/** lgtm doesn't know whether you looked at a chat outside Orca, only that it is still open. */
const OUTSIDE = { waiting: ['Waits for you', 'Waits'], working: ['Working', 'Works'], open: ['Open', 'Open'] } as const;

type Status = Pick<Card, 'alert' | 'mark' | 'status' | 'short'>;
/** The chat itself is done, but not what it started. */
export const waitsForHelpers = (helpers: number, where: SessionLine['where']): Status => ({
  alert: 'grey', mark: 'working', status: `Waits for ${count(helpers, 'helper')}${canShow(where) ? '' : ' outside Orca'}`, short: canShow(where) ? 'Working' : 'Works outside',
});

/** What a chat does. The words also say where, when that is not in Orca. */
export function chatStatus(chat: SessionLine): Status {
  const { state, where } = chat;
  const helpers = helpersAtWork(chat);
  if (helpers && state !== 'working' && state !== 'waiting') return waitsForHelpers(helpers, where);
  const [mark, word] = CHAT[state];
  const base = { alert: mark === 'asks' ? 'amber' : 'grey', mark } as const;
  if (canShow(where)) return { ...base, status: word };
  const [long, short] = OUTSIDE[state === 'waiting' || state === 'working' ? state : 'open'];
  return { ...base, status: `${long} outside Orca`, short: `${short} outside` };
}

/** The number of helpers stands behind the status, only while they work. Far away there is no room for it. */
function withHelpers(item: Item, status: Status): Status {
  const helpers = chatsOf(item).reduce((sum, chat) => sum + helpersAtWork(chat), 0);
  if (!helpers || !status.status.startsWith('Working')) return status;
  return { ...status, status: `${status.status}, ${count(helpers, 'helper')}`, short: status.short ?? status.status };
}

/** What a task does while it needs nothing from you. */
const STATE = {
  running: ['working', 'Working'],
  queued: ['waiting', 'In the queue'],
  ready: ['waiting', 'Waiting'],
  paused: ['waiting', 'Waiting'],
  away: ['waiting', 'Waits for GitHub'],
  done: ['done', 'Done'],
  abandoned: ['done', 'Abandoned'],
} as const;

/** The words of a status where there is little room. */
export const shortOf = ({ status, short }: Card) => short ?? ({ 'Waits in the terminal': 'Waits for you', 'Finished, not looked at yet': 'Finished' })[status] ?? status;

/** What it is about, where its status stands already. */
export const besideStatus = ({ why, about }: Card) => why ?? about;

/** Where the work goes, said only when that is not the main branch. */
export const intoOf = (item: Item): string => (item.kind === 'task' && item.task.target ? `into ${item.task.target}` : '');
export const whereOf = (item: Item): string => [item.project, intoOf(item)].filter(Boolean).join(', ');

/** What it does right now, as far as Orca says so. */
export const doingOf = ({ item }: Card): string => chatsOf(item).find(({ doing }) => doing)?.doing ?? '';

/** A list is quiet about work that goes well, and only the round of a loop and the agents of a swarm are news there. */
export const saysStatus = ({ alert, item }: Pick<Card, 'alert' | 'item'>) => alert !== 'grey' || (item.kind === 'task' && (!!item.task.round || !!item.task.agents || (item.task.open && !!contestIn(item.task))));

export const isPrivate = (item: Item) => item.kind === 'session' && item.session.private;

function read(item: Item, group: Group, tasks: ReadonlyMap<number, TaskLine>): Card {
  const base = { key: item.key, item, group, small: group === 'older' };
  if (item.kind === 'session') {
    const { label, text } = lineOf(item.session);
    const about = item.session.state === 'working' && text ? `${label}: ${text}` : text;
    return { ...base, ...withHelpers(item, chatStatus(item.session)), title: titleOf(item.session), about: item.session.private ? PRIVATE : about };
  }
  const { task, session } = item;
  const { alert, title } = task;
  const about = task.now;
  const step = task.steps.find(({ state }) => state === 'now');
  // What lgtm says begins with the status, and the card says that already.
  const after = (start: string) => (about.startsWith(start) ? about.slice(start.length) : about);
  if (alert === 'grey' && task.open && session?.state === 'waiting') return { ...base, alert: 'amber', mark: 'asks', status: 'Waits in the terminal', title, about: lineOf(session).text || about };
  if (task.asks) return { ...base, alert, mark: 'asks', status: 'Question', title, about: after('Question for you: ') };
  const waiting = waitingOf(task, tasks);
  if (task.queue && !waiting?.never && !task.untold) {
    const { place } = task.queue;
    // A list shows only this line, so it has to name the queue too.
    const why = waiting ? (waiting.about ?? waiting.text) : after(`In the queue, place ${place}. `);
    return { ...base, alert, mark: 'waiting', status: 'In the queue', title, about: `Place ${place} in the queue. ${why}`, ...(waiting?.why && { why: waiting.why }) };
  }
  if (waiting) return { ...base, alert, mark: 'waiting', status: waiting.text, short: waiting.short, title, about: waiting.about ?? about, ...(waiting.why && { why: waiting.why }) };
  const contest = task.open && contestIn(task);
  if (contest && (alert === 'grey' || task.state === 'your-turn' || task.state === 'needs-you')) {
    const [mark, short] = alert === 'grey' ? (['working', about.replace(/ attempts (is|are)/, '')] as const) : task.state === 'your-turn' ? (['ready', 'Pick one'] as const) : (['stopped', 'Stopped'] as const);
    return { ...base, alert, mark, status: about, short, title, about: attemptsLine(contest) };
  }
  if (task.state === 'needs-you') return { ...base, alert, mark: 'stopped', status: step ? `Stopped at ${step.name}` : 'Stopped', short: 'Stopped', title, about: after(`Stopped at ${step?.name}. `) };
  if (alert === 'red') return { ...base, alert, mark: 'silent', status: 'Gone silent', title, about: task.heardAt && step ? `${step.name}, no sign of life since ${timeOf(task.heardAt)}` : about };
  if (task.state === 'your-turn') return { ...base, alert, mark: 'ready', status: 'Ready for you', title, about: eyesOf(task) };
  if (task.state === 'remarks') return { ...base, alert, mark: 'ready', status: 'Fix something first?', short: 'Fix first?', title, about };
  if (alert === 'amber' && task.state === 'done') return { ...base, alert, mark: 'merge', status: 'Ready to merge', title, about: after('Done. ') };
  // lgtm watches your terminal only while it does the step itself. Of an agent it knows that it waits.
  if (task.untold) return { ...base, alert, mark: 'halfway', status: 'Your chat did not read it', short: 'Not read', title, about };
  if (alert === 'amber' && task.state !== 'running') return { ...base, alert, mark: 'waiting', status: 'Waits for you', title, about };
  if (alert === 'amber') return step?.who === MAIN ? { ...base, alert, mark: 'halfway', status: 'Your terminal stopped', title, about } : { ...base, alert, mark: 'asks', status: 'Waits in the terminal', short: 'Waits for you', title, about };
  if (task.waitsForChat) return { ...base, alert, mark: 'working', status: 'Waits for your chat', title, about };
  if (task.answered) return { ...base, alert, mark: 'waiting', status: 'Waiting', title, about };
  const [mark, status] = STATE[task.agents?.atWork ? 'running' : task.state];
  const several = task.agents && count(task.agents.of, 'agent');
  const now = several ? { alert, mark, status: `${status}, ${several}`, short: several } : withHelpers(item, { alert, mark, status });
  if (!task.round) return { ...base, ...now, title, about };
  const round = roundTitle(task.round);
  // At work the round says enough, also far away. While it waits, that comes first.
  if (mark === 'working') return { ...base, ...now, status: now.status.replace(status, round), short: round, title, about };
  return { ...base, ...now, status: `${status}, ${round.toLowerCase()}`, short: status, title, about };
}

export function cardsOf(groups: Groups): Card[] {
  const all = GROUPS.flatMap((group) => groups[group].map((item) => ({ item, group })));
  const tasks = new Map(all.flatMap(({ item }) => (item.kind === 'task' ? [[item.task.id, item.task] as const] : [])));
  return all.map(({ item, group }) => read(item, group, tasks));
}

const laneOf = ({ item }: Card, view: BoardView) => (view === 'project' ? item.project : item.kind === 'task' ? item.task.team : NO_TEAM);

function noteOf(cards: Card[]): string {
  const count = (group: Group) => cards.filter((card) => card.group === group).length;
  const needs = count('needsYou');
  if (needs) return needs === 1 ? '1 needs you' : `${needs} need you`;
  if (count('working')) return `${count('working')} at work`;
  if (count('finished')) return `${count('finished')} finished`;
  return `${count('older')} older`;
}

const NOTHING: ReadonlySet<string> = new Set();

/** Lanes and cards stay in the same order while nothing happens, so you find them by place. A card you moved is never folded away. */
export function lanesOf(cards: Card[], view: BoardView, unfolded: ReadonlySet<string>, moved = NOTHING): Lane[] {
  const byLane = Map.groupBy(cards, (card) => laneOf(card, view));
  const lanes = [...byLane].map(([name, all]): Lane => {
    const live = all.filter(({ small }) => !small).sort((a, b) => GROUPS.indexOf(a.group) - GROUPS.indexOf(b.group) || a.key.localeCompare(b.key, 'en', { numeric: true }));
    const older = all.filter(({ small }) => small).sort((a, b) => b.item.at - a.item.at);
    const shown = unfolded.has(name) ? older : older.filter(({ key }, i) => i < OLDER_SHOWN || moved.has(key));
    return {
      key: name, name, note: noteOf(all),
      cards: [...live, ...shown], hidden: older.length - shown.length, canFold: older.length > OLDER_SHOWN,
    };
  });
  const last = (name: string) => Number(name === NO_TEAM || name === NO_PROJECT);
  const quiet = (name: string) => Number(byLane.get(name)!.every(({ group }) => group === 'older'));
  return lanes.sort((a, b) => last(a.name) - last(b.name) || quiet(a.name) - quiet(b.name) || a.name.localeCompare(b.name));
}

/** While you point at the board, cards keep their place in the lane. A click must hit what you see. */
export function keepLanes(shown: Lane[], next: Lane[]): Lane[] {
  return keepOrder(shown, next).map((lane) => {
    const before = shown.find(({ key }) => key === lane.key);
    if (!before) return lane;
    const small = new Map(before.cards.map((card) => [card.key, card.small]));
    return { ...lane, cards: keepOrder(before.cards, lane.cards).map((card) => ({ ...card, small: small.get(card.key) ?? card.small })) };
  });
}

type Size = { width: number; height: number };
export const CARD: Size = { width: 320, height: 156 };
/** Two of these are as high as one live card. */
export const SMALL: Size = { width: 320, height: 70 };
export const NOTE: Size = { width: 260, height: 170 };
export const sizeOf = ({ small }: Card) => (small ? SMALL : CARD);

const GAP = 16;
const PAD = 12;
export const HEAD = 52;
/** The line above the older cards, when there is something to unfold. */
export const FOLD_HEAD = 48;
const LANE_GAP = 24;
/** How wide the lanes may run together, and how many columns one lane may have. */
export type Shape = { row: number; most: number };
/** Rows with room for 3 to 6 narrow lanes. The last one is a full screen at Far. */
const ROWS = [1080, 1448, 1816, 2184];
const SHAPES: Shape[] = ROWS.flatMap((row) => [{ row, most: 3 }, { row, most: 2 }]);
const WIDEST: Shape = { row: ROWS.at(-1)!, most: 3 };
const MANY = 24;
const FEW = 16;
/** Another row must be this much better, or lanes would jump for every new card. */
const BETTER = 1.15;

type Spot = { x: number; y: number };
export type Box = Spot & Size;
/** `slots` are the places of the cards inside the lane, `foldAt` is the line above the older ones. */
export type LaneBox = Box & { slots: Box[]; foldAt: number | null };
export type Layout = { lanes: Map<string, LaneBox>; cards: Map<string, Spot>; right: number; bottom: number };

const fit = ({ right, bottom }: Layout, room: Size) => Math.min(1, room.width / right, room.height / bottom);

/** Many cards need the full width, and fewer take the shape of the window. */
export function shapeFor(lanes: Lane[], room: Size, was: Shape | null): Shape {
  const count = lanes.reduce((sum, { cards, hidden }) => sum + cards.length + hidden, 0);
  if (count > (was?.row === WIDEST.row ? FEW : MANY)) return WIDEST;
  const best = SHAPES.reduce((a, b) => (fit(layOut(lanes, b), room) > fit(layOut(lanes, a), room) ? b : a));
  return was !== null && fit(layOut(lanes, best), room) < fit(layOut(lanes, was), room) * BETTER ? was : best;
}

/** An older card counts half. Unfolding only adds rows, so no card changes its column. */
function columnsOf({ cards }: Lane, most: number) {
  const live = cards.filter(({ small }) => !small).length;
  const room = live + Math.min(cards.length - live, OLDER_SHOWN) / 2;
  return Math.min(most, room <= 1.5 ? 1 : room <= 4 ? 2 : 3);
}

function boxOf(lane: Lane, most: number): Size & Pick<LaneBox, 'slots' | 'foldAt'> {
  const columns = columnsOf(lane, most);
  const slots = new Map<string, Box>();
  let y = HEAD;
  const put = (cards: Card[], size: Size) => {
    cards.forEach(({ key }, i) => slots.set(key, { x: PAD + (i % columns) * (size.width + GAP), y: y + Math.floor(i / columns) * (size.height + GAP), ...size }));
    y += Math.ceil(cards.length / columns) * (size.height + GAP);
  };
  const live = lane.cards.filter(({ small }) => !small);
  const older = lane.cards.filter(({ small }) => small);
  put(live, CARD);
  const foldAt = live.length && lane.canFold ? y - GAP : null;
  if (foldAt !== null) y += FOLD_HEAD - GAP;
  put(older, SMALL);
  return { width: PAD * 2 + columns * CARD.width + (columns - 1) * GAP, height: y - GAP + PAD, slots: lane.cards.map(({ key }) => slots.get(key)!), foldAt };
}

/** Puts each lane in the highest free place, from the left. */
export function layOut(lanes: Lane[], { row, most } = SHAPES[0]!): Layout {
  const layout: Layout = { lanes: new Map(), cards: new Map(), right: 0, bottom: 0 };
  for (const lane of lanes) {
    const box = boxOf(lane, most);
    const placed = [...layout.lanes.values()];
    const spots = [0, ...placed.map(({ x, width }) => x + width + LANE_GAP)]
      .filter((x) => x === 0 || x + box.width <= row)
      .map((x) => ({ x, y: Math.max(0, ...placed.filter((one) => one.x < x + box.width + LANE_GAP && x < one.x + one.width + LANE_GAP).map((one) => one.y + one.height + LANE_GAP)) }));
    const { x, y } = spots.reduce((best, one) => (one.y < best.y || (one.y === best.y && one.x < best.x) ? one : best));
    layout.lanes.set(lane.key, { ...box, x, y });
    lane.cards.forEach(({ key }, i) => layout.cards.set(key, { x: x + box.slots[i]!.x, y: y + box.slots[i]!.y }));
    layout.right = Math.max(layout.right, x + box.width);
    layout.bottom = Math.max(layout.bottom, y + box.height);
  }
  return layout;
}

/** What stands on the board. `loose` came while you pointed at it, and has no place in a lane yet. */
export type Drawn = { lanes: Lane[]; loose: Card[]; layout: Layout };

/**
 * While you point at the board nothing on it moves. A click must hit what you see.
 * Every card stays in its lane and only gets its new words. What is new stands below all lanes until you leave, and beside what you `placed` there.
 */
export function holdStill(shown: Drawn, next: Lane[], all: Card[], placed: Box[]): Drawn {
  const newest = new Map(all.map((card) => [card.key, card]));
  const stay = (cards: Card[]) => cards.flatMap(({ key, small }) => (newest.has(key) ? [{ ...newest.get(key)!, small }] : []));
  const layout: Layout = { ...shown.layout, lanes: new Map(shown.layout.lanes), cards: new Map(shown.layout.cards) };
  const lanes = shown.lanes.map((lane) => {
    const box = layout.lanes.get(lane.key)!;
    layout.lanes.set(lane.key, { ...box, slots: box.slots.filter((_, i) => newest.has(lane.cards[i]!.key)) });
    return { ...lane, note: next.find(({ key }) => key === lane.key)?.note ?? lane.note, cards: stay(lane.cards) };
  });
  const loose = stay(shown.loose);
  const there = new Set([...lanes.flatMap(({ cards }) => cards), ...loose].map(({ key }) => key));
  const columns = Math.max(1, Math.floor((layout.right + GAP) / (CARD.width + GAP)));
  const spotAt = (i: number) => ({ x: (i % columns) * (CARD.width + GAP), y: layout.bottom + LANE_GAP + Math.floor(i / columns) * (CARD.height + GAP) });
  const taken = [...placed, ...loose.map(({ key }) => ({ ...layout.cards.get(key)!, ...CARD }))];
  const isTaken = ({ x, y }: Spot) => taken.some((one) => one.x < x + CARD.width && x < one.x + one.width && one.y < y + CARD.height && y < one.y + one.height);
  // An older card is no news. It only got its turn because another one left.
  for (const card of next.flatMap(({ cards }) => cards).filter(({ key, small }) => !small && !there.has(key))) {
    let i = 0;
    while (isTaken(spotAt(i))) i++;
    layout.cards.set(card.key, spotAt(i));
    taken.push({ ...spotAt(i), ...CARD });
    loose.push(card);
  }
  return { lanes, loose, layout };
}

export type Level = 'far' | 'middle' | 'close';
export const ZOOM: Record<Level, number> = { far: 0.5, middle: 1, close: 1.6 };
/** A card shows more when you come closer. Its size stays the same, so nothing moves. */
export const levelAt = (zoom: number): Level => (zoom < 0.75 ? 'far' : zoom < 1.3 ? 'middle' : 'close');

/** The first look: everything, as big as the window allows. A board too big for that starts from the top, at Far. */
export const startZoom = (layout: Layout, room: Size) => Math.max(ZOOM.far, fit(layout, room));

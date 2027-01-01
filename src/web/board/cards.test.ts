import { expect, test } from 'vitest';
import type { SessionLine, TaskLine } from '../api.ts';
import { groupWork } from '../work.ts';
import { besideStatus, cardsOf, type Drawn, holdStill, keepLanes, type Lane, lanesOf, layOut, type Shape, shapeFor, saysStatus, shortOf, sizeOf, startZoom, whereOf } from './cards.ts';

const NOW = 100 * 24 * 3_600_000;
const steps = (at: number): TaskLine['steps'] => ['main', 'you', 'code-reviewer'].map((who, i) => ({ name: who, who, state: i < at ? 'past' : i === at ? 'now' : 'next' }));
const task = (id: number, more: Partial<TaskLine> = {}): TaskLine => ({
  id, title: `t${id}`, project: 'shop', team: 'Build', now: 'Do, done by your terminal', alert: 'grey', open: true, changedAt: NOW - id, state: 'running', steps: steps(0), heardAt: null, asks: false, untold: false, proven: null, decisions: 2, after: [], picture: null, wide: null, ...more,
});
const chat = (id: string, more: Partial<SessionLine> = {}): SessionLine => ({
  id, project: 'shop', workspace: '', branch: '', title: id, asked: '', said: '', doing: '', state: 'idle', since: NOW - 1000, open: true, task: null, step: null, where: 'orca', folder: '', private: false, helpersPrivate: false, helpers: [], helperCount: { working: 0, done: 0 }, helpersUnreadable: false, ...more,
});
const board = (tasks: TaskLine[], sessions: SessionLine[], view: 'project' | 'team' = 'project', unfolded: string[] = []) =>
  lanesOf(cardsOf(groupWork(tasks, sessions, NOW)), view, new Set(unfolded));
const names = (lanes: ReturnType<typeof board>) => Object.fromEntries(lanes.map((lane) => [lane.name, lane.cards.map(({ key }) => key)]));

const mixed = [task(1), task(2, { project: 'blog', team: 'Design', alert: 'amber', state: 'your-turn', steps: steps(1), proven: 1 }), task(3, { steps: steps(2) }), task(4, { state: 'ready' })];

test('one set of work in two groupings', () => {
  const chats = [chat('a', { state: 'working' })];
  expect(names(board(mixed, chats, 'project'))).toEqual({ blog: ['task 2'], shop: ['a', 'task 1', 'task 3', 'task 4'] });
  expect(names(board(mixed, chats, 'team'))).toEqual({ Build: ['task 1', 'task 3', 'task 4'], Design: ['task 2'], 'No team': ['a'] });
});

test('every card says its status in words, and only what needs you has colour', () => {
  const cards = cardsOf(groupWork([...mixed, task(5, { alert: 'red', state: 'needs-you' }), task(6, { alert: 'red' }), task(7, { open: false, state: 'done', alert: 'amber' }), task(8, { alert: 'amber', state: 'remarks', steps: steps(2) })], [chat('b', { state: 'waiting' })], NOW));
  const found = Object.fromEntries(cards.map(({ key, status, alert }) => [key, `${alert}: ${status}`]));
  expect(found).toEqual({
    'task 1': 'grey: Working', 'task 2': 'amber: Ready for you', 'task 3': 'grey: Working', 'task 4': 'grey: Waiting',
    'task 5': 'red: Stopped at main', 'task 6': 'red: Gone silent', 'task 7': 'amber: Ready to merge', 'task 8': 'amber: Fix something first?', b: 'amber: Waits in the terminal',
  });
  expect(cards.find(({ key }) => key === 'task 2')!.about).toBe('1 of 2 decisions needs your eyes');
});

test('a card in a loop says its round, also while nobody works', () => {
  const round = { number: 2, of: 5 };
  const cards = cardsOf(groupWork([task(1, { round }), task(2, { round, state: 'ready' })], [], NOW));
  expect(cards.map((card) => [card.status, shortOf(card), card.mark])).toEqual([['Round 2 of 5', 'Round 2 of 5', 'working'], ['Waiting, round 2 of 5', 'Waiting', 'waiting']]);
  const auto = { number: 4, of: 'auto' as const };
  expect(cardsOf(groupWork([task(1, { round: auto }), task(2, { round: auto, state: 'ready' })], [], NOW)).map(({ status }) => status)).toEqual(['Round 4, auto', 'Waiting, round 4, auto']);
});

test('a card names the branch that its work goes to only when that is not the main branch', () => {
  const cards = cardsOf(groupWork([task(1), task(2, { target: 'feature' })], [], NOW));
  expect(cards.map(({ item }) => whereOf(item))).toEqual(['shop', 'shop, into feature']);
});

test('an agent that has your answer coming is not at work yet', () => {
  const now = 'Do waits for one of the 2 agents at work to finish';
  const [card] = cardsOf(groupWork([task(1, { answered: true, now })], [], NOW));
  expect(card).toMatchObject({ alert: 'grey', mark: 'waiting', status: 'Waiting', about: now });
});

test('a task in the queue counts as waiting, and says so also where a list shows only one line', () => {
  const queued = (id: number, place: number, more: Partial<TaskLine> = {}) => task(id, { state: 'queued', queue: { place, since: 0, open: 3, limit: 3 }, now: `In the queue, place ${place}. It starts by itself when there is room`, ...more });
  const gone = task(3, { open: false, state: 'abandoned' });
  const cards = cardsOf(groupWork([task(1), gone, queued(4, 1), queued(5, 2, { after: [1], afterWhy: { 1: 'uses it' } }), queued(6, 3, { after: [3], alert: 'amber' })], [], NOW));
  expect(cards.filter(({ item }) => item.kind === 'task' && item.task.queue).map(({ group, mark, alert, status, about }) => [group, mark, alert, status, about])).toEqual([
    ['needsYou', 'waiting', 'amber', 'Task 3 was abandoned', 'In the queue, place 3. It starts by itself when there is room'],
    ['working', 'waiting', 'grey', 'In the queue', 'Place 1 in the queue. It starts by itself when there is room'],
    ['working', 'waiting', 'grey', 'In the queue', 'Place 2 in the queue. Waiting for task 1: uses it'],
  ]);
});

const cardOf = (more: Partial<SessionLine>) => cardsOf(groupWork([], [chat('a', more)], NOW))[0]!;

test('only a private chat hides its words, and one without a title is not private', () => {
  expect(cardOf({ title: '', project: 'No project', state: 'working', private: true })).toMatchObject({ title: 'Private chat', about: "It is not in one of your projects, so lgtm doesn't show what it is about." });
  expect(cardOf({ title: '', where: 'terminal', state: 'working' })).toMatchObject({ title: 'shop', about: '' });
});

test('a chat outside Orca says so, and is amber only when it waits', () => {
  const words = (more: Partial<SessionLine>) => {
    const card = cardOf(more);
    return [card.alert, card.status, shortOf(card)];
  };
  expect(words({ where: 'terminal', state: 'waiting' })).toEqual(['amber', 'Waits for you outside Orca', 'Waits outside']);
  expect(words({ where: 'editor', state: 'working' })).toEqual(['grey', 'Working outside Orca', 'Works outside']);
  expect(words({ where: 'elsewhere', state: 'idle' })).toEqual(['grey', 'Open outside Orca', 'Open outside']);
  expect(words({ state: 'finished' })).toEqual(['grey', 'Finished, not looked at yet', 'Finished']);
});

test('a card carries the number of helpers only while they work, and not where there is no room', () => {
  const helper = (id: string, state: 'working' | 'finished' | 'silent' = 'working') => ({ id, parent: null, type: 'Explore', about: '', model: null, startedAt: NOW, heardAt: NOW, state });
  const words = (more: Partial<SessionLine>) => [cardOf(more).status, shortOf(cardOf(more))];
  const helpers = [helper('1'), helper('2'), helper('3', 'finished'), helper('4', 'silent')];
  expect(words({ state: 'working', helpers })).toEqual(['Working, 2 helpers', 'Working']);
  expect(words({ state: 'working', helpers, where: 'editor' })).toEqual(['Working outside Orca, 2 helpers', 'Works outside']);
  expect(words({ state: 'working', helpers: helpers.slice(2) })).toEqual(['Working', 'Working']);
  expect(words({ state: 'waiting', helpers })).toEqual(['Waits in the terminal', 'Waits for you']);
  expect(cardOf({ state: 'finished', helpers })).toMatchObject({ status: 'Waits for 2 helpers', group: 'working' });
  const chats = [chat('main', { task: 1, helpers: [helper('1')] }), chat('agent', { task: 1, step: 'Do', state: 'working', helpers: [helper('2')] })];
  expect(cardsOf(groupWork([task(1)], chats, NOW))[0]!.status).toBe('Working, 2 helpers');
});

test('a card that waits for a task says why', () => {
  const card = (more: Partial<TaskLine>) => cardsOf(groupWork([task(1), task(2, { state: 'ready', after: [1], now: 'Do waits for task 1', ...more })], [], NOW)).find(({ key }) => key === 'task 2')!;
  expect(card({ afterWhy: { 1: 'uses its new table' } })).toMatchObject({ status: 'Waiting for task 1', why: 'uses its new table', about: 'Waiting for task 1: uses its new table' });
  expect(besideStatus(card({ afterWhy: { 1: 'uses its new table' } }))).toBe('uses its new table');
  const old = card({});
  expect(old).toMatchObject({ status: 'Waiting for task 1', about: 'Do waits for task 1' });
  expect(old).not.toHaveProperty('why');
});

test('a lane shows a few older chats until you ask for the rest', () => {
  const old = ['a', 'b', 'c', 'd', 'e'].map((id, i) => chat(id, { since: NOW - i }));
  expect(board([], old)).toMatchObject([{ hidden: 2, canFold: true, note: '5 older', cards: [{ key: 'a' }, { key: 'b' }, { key: 'c' }] }]);
  expect(board([], old, 'project', ['shop'])[0]).toMatchObject({ hidden: 0, canFold: true, cards: { length: 5 } });
});

test('a card you moved is never folded away', () => {
  const old = ['a', 'b', 'c', 'd', 'e'].map((id, i) => chat(id, { since: NOW - i }));
  const lanes = lanesOf(cardsOf(groupWork([], old, NOW)), 'project', new Set(), new Set(['e']));
  expect(lanes[0]).toMatchObject({ hidden: 1, cards: [{ key: 'a' }, { key: 'b' }, { key: 'c' }, { key: 'e' }] });
});

const SCREEN = { width: 1080, height: 756 };
const boxesOf = (lanes: Lane[], shape: Shape) => {
  const { cards, lanes: frames } = layOut(lanes, shape);
  return { cards: lanes.flatMap((lane) => lane.cards).map((card) => ({ ...cards.get(card.key)!, ...sizeOf(card) })), frames: [...frames.values()] };
};

test.each([5, 60])('no two cards and no two lanes overlap, with %i tasks and older chats', (count) => {
  const chats = Array.from({ length: 30 }, (_, i) => chat(`c${i}`, { project: `p${i % 9}` }));
  const lanes = board(Array.from({ length: count }, (_, i) => task(i + 1, { project: `p${i % 7}` })), chats, 'project', ['p1']);
  const { cards, frames } = boxesOf(lanes, shapeFor(lanes, SCREEN, null));
  for (const all of [cards, frames]) {
    const hits = all.flatMap((a, i) => all.slice(i + 1).filter((b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height));
    expect(hits).toEqual([]);
  }
  expect(cards.every((card) => frames.some((lane) => card.x > lane.x && card.y > lane.y && card.x + card.width < lane.x + lane.width && card.y + card.height < lane.y + lane.height))).toBe(true);
});

test('showing the older chats moves no card to another column', () => {
  const old = Array.from({ length: 9 }, (_, i) => chat(`c${i}`, { since: NOW - i }));
  const columns = (unfolded: string[]) => [...layOut(board([task(1), task(2)], old, 'project', unfolded)).cards].map(([key, { x }]) => [key, x]);
  expect(Object.fromEntries(columns(['shop']))).toMatchObject(Object.fromEntries(columns([])));
});

test('the board gets narrow again only when clearly fewer cards are left', () => {
  const lanes = (count: number) => board(Array.from({ length: count }, (_, i) => task(i + 1)), []);
  const row = (count: number, was: number) => shapeFor(lanes(count), SCREEN, { row: was, most: 3 }).row;
  expect([row(24, 1080), row(25, 1080), row(17, 2184)]).toEqual([1080, 2184, 2184]);
});

test('cards keep their place while you point at the board', () => {
  const before = board([task(1), task(2)], []);
  const after = board([task(1), task(2, { alert: 'amber', state: 'your-turn' })], []);
  expect(after[0]!.cards.map(({ key }) => key)).toEqual(['task 2', 'task 1']);
  const kept = keepLanes(before, after)[0]!.cards;
  expect(kept.map(({ key, alert }) => `${key} ${alert}`)).toEqual(['task 1 grey', 'task 2 amber']);
});

test('while you point at the board nothing moves, and what is new stands below it', () => {
  const lanes = board([task(1), task(2), task(3)], []);
  const layout = layOut(lanes, { row: 1080, most: 3 });
  const spots = (drawn: Drawn) => Object.fromEntries([...drawn.layout.cards].filter(([key]) => [...drawn.lanes.flatMap(({ cards }) => cards), ...drawn.loose].some((card) => card.key === key)));
  const now = (...tasks: TaskLine[]) => board(tasks, []);
  const cardsIn = (lanes: Lane[]) => lanes.flatMap(({ cards }) => cards);

  // 2 begins to need you, 3 is gone, and 4 and 5 are new.
  const next = now(task(1), task(2, { alert: 'amber', state: 'your-turn' }), task(4), task(5, { project: 'other' }));
  const held = holdStill({ lanes, loose: [], layout }, next, cardsIn(next), []);
  expect(held.lanes[0]!.cards.map(({ key, alert }) => `${key} ${alert}`)).toEqual(['task 1 grey', 'task 2 amber']);
  expect(held.lanes[0]!.cards).toHaveLength(held.layout.lanes.get(held.lanes[0]!.key)!.slots.length);
  expect([spots(held)['task 1'], spots(held)['task 2']]).toEqual([layout.cards.get('task 1'), layout.cards.get('task 2')]);
  expect(held.loose.map(({ key }) => key).sort()).toEqual(['task 4', 'task 5']);
  expect(held.loose.every(({ key }) => spots(held)[key]!.y > layout.bottom)).toBe(true);

  // 4 goes, 6 may take its place, and 5 stays where it is.
  const later = now(task(1), task(2), task(5, { project: 'other' }), task(6));
  const again = holdStill(held, later, cardsIn(later), []);
  expect(spots(again)['task 5']).toEqual(spots(held)['task 5']);
  expect(new Set(Object.values(spots(again)).map(({ x, y }) => `${x} ${y}`)).size).toBe(4);

  // A card that you put there yourself keeps its place for itself.
  const mine = { ...spots(held)['task 5']!, width: 320, height: 156 };
  const beside = holdStill({ lanes, loose: [], layout }, next, cardsIn(next), [mine]);
  expect(beside.loose.map(({ key }) => spots(beside)[key])).not.toContainEqual(spots(held)['task 5']);
});

test('a normal day fits on one screen in readable size, in a high and in a low window', () => {
  const chats = ['blog', 'game', 'game', 'game', 'menu', 'menu', 'menu'].map((project, i) => chat(`c${i}`, { project }));
  const quiet = board([task(1)], chats);
  const busier = board(Array.from({ length: 6 }, (_, i) => task(i + 1)), chats);
  const zoom = (lanes: Lane[], room: { width: number; height: number }) => startZoom(layOut(lanes, shapeFor(lanes, room, null)), room);
  const low = { width: 1176, height: 490 };
  expect(zoom(quiet, SCREEN)).toBe(1);
  expect(zoom(quiet, low)).toBeGreaterThan(0.75);
  expect(zoom(busier, low)).toBeGreaterThan(0.6);
  expect(zoom(board(Array.from({ length: 60 }, (_, i) => task(i + 1)), []), low)).toBe(0.5);
});

test('lanes stay where they are when another shape is only a little better', () => {
  const lanes = board([task(1)], [chat('a', { project: 'blog' }), chat('b', { project: 'game' }), chat('c', { project: 'menu' })]);
  const room = { width: 1400, height: 756 };
  expect([shapeFor(lanes, room, null).row, shapeFor(lanes, room, { row: 1448, most: 3 }).row]).toEqual([1080, 1448]);
});

test('lanes get higher when that fills the window better', () => {
  const projects = ['game', 'game', 'game', 'game', 'game', 'game', 'menu', 'menu', 'menu', 'shop', 'shop', 'shop', 'shop', 'shop'];
  const lanes = board(projects.map((project, i) => task(i + 1, { project })), []);
  const zoom = (shape: Shape) => startZoom(layOut(lanes, shape), SCREEN);
  const shape = shapeFor(lanes, SCREEN, null);
  expect(shape.most).toBe(2);
  expect(zoom(shape)).toBeGreaterThan(1.1 * Math.max(...[1080, 1448, 1816, 2184].map((row) => zoom({ row, most: 3 }))));
});

test('a step that your chat did not read yet does not say that it works', () => {
  const [card] = cardsOf(groupWork([task(1, { waitsForChat: true })], [], NOW));
  expect(card).toMatchObject({ status: 'Waits for your chat', alert: 'grey' });
});

test('work at origin says that it waits there, and for you only when it does', () => {
  const [mine, theirs] = cardsOf(groupWork([
    task(1, { state: 'away', alert: 'amber', now: 'Pull request #12 waits until you merge it on GitHub' }), task(2, { state: 'away', now: 'Pull request #13 waits for one check on GitHub' }),
  ], [], NOW));
  expect(mine).toMatchObject({ group: 'needsYou', mark: 'waiting', status: 'Waits for you', about: 'Pull request #12 waits until you merge it on GitHub' });
  expect(theirs).toMatchObject({ group: 'working', status: 'Waits for GitHub', about: 'Pull request #13 waits for one check on GitHub' });
});

test('the card of a contest says how many attempts are ready, and what each does', () => {
  const contest = (says: string[]): TaskLine['contest'] => ({ id: 1, letter: 'A', of: says.length, way: '', alone: false, attempts: says.map((one, i) => ({ id: i + 1, letter: (['A', 'B', 'C'] as const)[i]!, says: one, alert: 'grey', state: 'running', changedAt: 0 })) });
  const cardOf = (more: Partial<TaskLine>) => cardsOf(groupWork([task(1, more)], [], NOW))[0]!;
  expect(cardOf({ now: '1 of 2 attempts is ready', contest: contest(['Ready', 'Do'])! })).toMatchObject({ mark: 'working', status: '1 of 2 attempts is ready', short: '1 of 2 ready', about: 'A: Ready. B: Do' });
  expect(cardOf({ now: 'Ready for you to pick one', alert: 'amber', state: 'your-turn', contest: contest(['Ready', 'Ready'])! })).toMatchObject({ group: 'needsYou', mark: 'ready', status: 'Ready for you to pick one', short: 'Pick one' });
  expect(cardOf({ now: 'Both attempts stopped', alert: 'red', state: 'needs-you', contest: contest(['Stopped at Do', 'Stopped at Check'])! })).toMatchObject({ mark: 'stopped', status: 'Both attempts stopped' });
  expect(cardOf({ now: 'Attempt B: builder asks you: Newest first?', alert: 'amber', asks: true, contest: contest(['Do', 'Asks you'])! })).toMatchObject({ mark: 'asks', status: 'Question', about: 'Attempt B: builder asks you: Newest first?' });
  expect(cardOf({ now: 'You picked none of the attempts', open: false, state: 'abandoned', contest: contest(['Ended', 'Ended'])! })).toMatchObject({ group: 'older', status: 'Abandoned', about: 'You picked none of the attempts' });
});

test('a card says how many agents share its step, also while the first one waits for the others', () => {
  const agents = { of: 3, atWork: 2 };
  const cards = cardsOf(groupWork([task(1, { agents }), task(2, { agents, state: 'ready' }), task(3, { agents: { of: 3, atWork: 0 }, state: 'ready' }), task(4, { agents, round: { number: 1, of: 5 } })], [], NOW));
  expect(cards.every(saysStatus)).toBe(true);
  expect(cards.map((card) => [card.status, shortOf(card), card.mark])).toEqual([
    ['Working, 3 agents', '3 agents', 'working'], ['Working, 3 agents', '3 agents', 'working'], ['Waiting, 3 agents', '3 agents', 'waiting'], ['Round 1 of 5, 3 agents', 'Round 1 of 5', 'working'],
  ]);
});

import { expect, test } from 'vitest';
import type { SessionLine, TaskLine } from '../api.ts';
import { groupWork } from '../work.ts';
import { cardsOf, keepLanes, type Lane, lanesOf, layOut, rowFor, shortOf, sizeOf, startZoom, wordsOf } from './cards.ts';

const NOW = 100 * 24 * 3_600_000;
const steps = (at: number): TaskLine['steps'] => ['main', 'you', 'code-reviewer'].map((who, i) => ({ name: who, who, state: i < at ? 'past' : i === at ? 'now' : 'next' }));
const task = (id: number, more: Partial<TaskLine> = {}): TaskLine => ({
  id, title: `t${id}`, project: 'shop', team: 'Build', now: 'Do, done by your terminal', alert: 'grey', open: true, changedAt: NOW - id, state: 'running', steps: steps(0), heardAt: null, proven: null, decisions: 2, after: [], ...more,
});
const chat = (id: string, more: Partial<SessionLine> = {}): SessionLine => ({
  id, project: 'shop', workspace: '', branch: '', title: id, asked: '', said: '', state: 'idle', since: NOW - 1000, open: true, task: null, step: null, where: 'orca', folder: '', private: false, helpersPrivate: false, helpers: [], helperCount: { working: 0, done: 0 }, helpersUnreadable: false, ...more,
});
const board = (tasks: TaskLine[], sessions: SessionLine[], view: 'project' | 'team' | 'overall' = 'project', unfolded: string[] = []) =>
  lanesOf(cardsOf(groupWork(tasks, sessions, NOW)), view, new Set(unfolded));
const names = (lanes: ReturnType<typeof board>) => Object.fromEntries(lanes.map((lane) => [lane.name, lane.cards.map(({ key }) => key)]));

const mixed = [task(1), task(2, { project: 'blog', team: 'Design', alert: 'amber', state: 'your-turn', steps: steps(1), proven: 1 }), task(3, { steps: steps(2) }), task(4, { state: 'ready' })];

test('one set of work in three groupings', () => {
  const chats = [chat('a', { state: 'working' })];
  expect(names(board(mixed, chats, 'project'))).toEqual({ blog: ['task 2'], shop: ['a', 'task 1', 'task 3', 'task 4'] });
  expect(names(board(mixed, chats, 'team'))).toEqual({ Build: ['task 1', 'task 3', 'task 4'], Design: ['task 2'], 'No team': ['a'] });
  expect(names(board(mixed, chats, 'overall'))).toEqual({ 'Needs you': ['task 2'], Working: ['a', 'task 1'], 'Code review': ['task 3'], Waiting: ['task 4'] });
});

test('every card says its status in words, and only what needs you has colour', () => {
  const cards = cardsOf(groupWork([...mixed, task(5, { alert: 'red', state: 'needs-you' }), task(6, { alert: 'red' }), task(7, { open: false, state: 'done', alert: 'amber' })], [chat('b', { state: 'waiting' })], NOW));
  const found = Object.fromEntries(cards.map(({ key, status, alert }) => [key, `${alert}: ${status}`]));
  expect(found).toEqual({
    'task 1': 'grey: Working', 'task 2': 'amber: Ready for you', 'task 3': 'grey: Working', 'task 4': 'grey: Waiting',
    'task 5': 'red: Stopped', 'task 6': 'red: Gone silent', 'task 7': 'amber: Ready to merge', b: 'amber: Waits for you',
  });
  expect(cards.find(({ key }) => key === 'task 2')!.about).toBe('1 of 2 decisions proven');
});

test('in the list, red and amber come with their reason first', () => {
  const words = (status: string, about: string, alert: 'red' | 'amber' | 'grey' = 'red') => Object.values(wordsOf({ status, about, alert }));
  expect(words('Gone silent', 'Code review, done by code-reviewer')).toEqual(['Gone silent.', 'Code review, done by code-reviewer']);
  expect(words('Stopped', 'Stopped at Do. Tests fail')).toEqual(['Stopped at Do.', 'Tests fail']);
  expect(words('Waits for you in Orca', 'Question for you in Orca: Which one?', 'amber')).toEqual(['Question for you in Orca:', 'Which one?']);
  expect(words('Working', 'Do, done by your terminal', 'grey')).toEqual(['', 'Do, done by your terminal']);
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
  expect(words({ state: 'waiting', helpers })).toEqual(['Waits for you', 'Waits for you']);
  expect(cardOf({ state: 'finished', helpers })).toMatchObject({ status: 'Waits for 2 helpers', group: 'working' });
  const chats = [chat('main', { task: 1, helpers: [helper('1')] }), chat('agent', { task: 1, step: 'Do', state: 'working', helpers: [helper('2')] })];
  expect(cardsOf(groupWork([task(1)], chats, NOW))[0]!.status).toBe('Working, 2 helpers');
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
const boxesOf = (lanes: Lane[], row: number) => {
  const { cards, lanes: frames } = layOut(lanes, row);
  return { cards: lanes.flatMap((lane) => lane.cards).map((card) => ({ ...cards.get(card.key)!, ...sizeOf(card) })), frames: [...frames.values()] };
};

test.each([5, 60])('no two cards and no two lanes overlap, with %i tasks and older chats', (count) => {
  const chats = Array.from({ length: 30 }, (_, i) => chat(`c${i}`, { project: `p${i % 9}` }));
  const lanes = board(Array.from({ length: count }, (_, i) => task(i + 1, { project: `p${i % 7}` })), chats, 'project', ['p1']);
  const { cards, frames } = boxesOf(lanes, rowFor(lanes, SCREEN, null));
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
  const row = (count: number, was: number) => rowFor(lanes(count), SCREEN, was);
  expect([row(24, 1080), row(25, 1080), row(17, 2184)]).toEqual([1080, 2184, 2184]);
});

test('cards keep their place while you point at the board', () => {
  const before = board([task(1), task(2)], []);
  const after = board([task(1), task(2, { alert: 'amber', state: 'your-turn' })], []);
  expect(after[0]!.cards.map(({ key }) => key)).toEqual(['task 2', 'task 1']);
  const kept = keepLanes(before, after)[0]!.cards;
  expect(kept.map(({ key, alert }) => `${key} ${alert}`)).toEqual(['task 1 grey', 'task 2 amber']);
});

test('a normal day fits on one screen in readable size, in a high and in a low window', () => {
  const chats = ['blog', 'game', 'game', 'game', 'menu', 'menu', 'menu'].map((project, i) => chat(`c${i}`, { project }));
  const quiet = board([task(1)], chats);
  const busier = board(Array.from({ length: 6 }, (_, i) => task(i + 1)), chats);
  const zoom = (lanes: Lane[], room: { width: number; height: number }) => startZoom(layOut(lanes, rowFor(lanes, room, null)), room);
  const low = { width: 1176, height: 490 };
  expect(zoom(quiet, SCREEN)).toBe(1);
  expect(zoom(quiet, low)).toBeGreaterThan(0.75);
  expect(zoom(busier, low)).toBeGreaterThan(0.6);
  expect(zoom(board(Array.from({ length: 60 }, (_, i) => task(i + 1)), []), low)).toBe(0.5);
});

test('lanes stay where they are when another shape is only a little better', () => {
  const lanes = board([task(1)], [chat('a', { project: 'blog' }), chat('b', { project: 'game' }), chat('c', { project: 'menu' })]);
  const room = { width: 1400, height: 756 };
  expect([rowFor(lanes, room, null), rowFor(lanes, room, 1448)]).toEqual([1080, 1448]);
});

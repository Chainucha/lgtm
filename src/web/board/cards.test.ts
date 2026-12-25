import { expect, test } from 'vitest';
import type { SessionLine, TaskLine } from '../api.ts';
import { groupWork } from '../work.ts';
import { CARD, cardsOf, keepLanes, lanesOf, layOut } from './cards.ts';

const NOW = 100 * 24 * 3_600_000;
const steps = (at: number): TaskLine['steps'] => ['main', 'you', 'code-reviewer'].map((who, i) => ({ name: who, who, state: i < at ? 'past' : i === at ? 'now' : 'next' }));
const task = (id: number, more: Partial<TaskLine> = {}): TaskLine => ({
  id, title: `t${id}`, project: 'shop', team: 'Build', now: 'Do, done by your terminal', alert: 'grey', open: true, changedAt: NOW - id, state: 'running', steps: steps(0), heardAt: null, proven: null, decisions: 2, ...more,
});
const chat = (id: string, more: Partial<SessionLine> = {}): SessionLine => ({
  id, project: 'shop', workspace: '', branch: '', title: id, asked: '', said: '', state: 'idle', since: NOW - 1000, open: true, task: null, ...more,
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

test('a chat without words says why it has none', () => {
  expect(cardsOf(groupWork([], [chat('a', { title: '', project: 'No project', state: 'working' })], NOW))[0]!.title).toBe('A chat outside your projects');
});

test('a lane shows a few older chats until you ask for the rest', () => {
  const old = ['a', 'b', 'c', 'd', 'e'].map((id, i) => chat(id, { since: NOW - i }));
  expect(board([], old)).toMatchObject([{ hidden: 2, canFold: true, note: 'Quiet', cards: [{ key: 'a' }, { key: 'b' }, { key: 'c' }] }]);
  expect(board([], old, 'project', ['shop'])[0]).toMatchObject({ hidden: 0, canFold: true, cards: { length: 5 } });
});

test('no two cards and no two lanes overlap', () => {
  const lanes = board(Array.from({ length: 60 }, (_, i) => task(i + 1, { project: `p${i % 7}` })), []);
  const { cards, lanes: frames } = layOut(lanes);
  const boxes = [[...cards.values()].map((spot) => ({ ...spot, ...CARD })), [...frames.values()]];
  for (const all of boxes) {
    const hits = all.flatMap((a, i) => all.slice(i + 1).filter((b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height));
    expect(hits).toEqual([]);
  }
  expect(cards.size).toBe(60);
  const { right, bottom } = layOut(lanes);
  expect(right / bottom).toBeGreaterThan(1.2);
});

test('cards keep their place while you point at the board', () => {
  const before = board([task(1), task(2)], []);
  const after = board([task(1), task(2, { alert: 'amber', state: 'your-turn' })], []);
  expect(after[0]!.cards.map(({ key }) => key)).toEqual(['task 2', 'task 1']);
  const kept = keepLanes(before, after)[0]!.cards;
  expect(kept.map(({ key, alert }) => `${key} ${alert}`)).toEqual(['task 1 grey', 'task 2 amber']);
});

test('a few small lanes use the width of the screen', () => {
  const small = board([task(1)], ['blog', 'game', 'game', 'game', 'menu', 'menu', 'menu'].map((project, i) => chat(`c${i}`, { project })));
  const { right, bottom } = layOut(small);
  expect(right / bottom).toBeGreaterThan(1.5);
});

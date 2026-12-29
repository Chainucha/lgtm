import { expect, test } from 'vitest';
import type { TaskLine } from '../api.ts';
import { groupWork } from '../work.ts';
import { areasOf, holdAreas, newsOf, type Shown } from './bento.ts';
import { cardsOf } from './cards.ts';

const NOW = 100 * 24 * 3_600_000;
const NEEDS = { alert: 'amber', state: 'your-turn' } as const;
const task = (id: number, more: Partial<TaskLine> = {}): TaskLine => ({
  id, title: `t${id}`, project: 'shop', team: 'Build', now: '', alert: 'grey', open: true, changedAt: NOW - id, state: 'running', steps: [], heardAt: null, asks: false, untold: false, proven: null, decisions: 1, after: [], picture: null, wide: null, ...more,
});
const cards = (...tasks: TaskLine[]) => cardsOf(groupWork(tasks, [], NOW));
const keys = ({ areas }: Shown) => Object.fromEntries(Object.entries(areas).filter(([, slots]) => slots.length).map(([area, slots]) => [area, slots.map(({ key, card }) => (card ? key : `gap of ${key}`))]));

test('what needs you is the large area, and what goes on is large when nothing does', () => {
  const rest = [task(2), task(3, { state: 'ready' }), task(4, { open: false, state: 'done' })];
  expect(areasOf(cards(task(1, NEEDS), ...rest))).toMatchObject({ large: 'needs', loose: [] });
  expect(areasOf(cards(...rest)).large).toBe('working');
  expect(areasOf([]).large).toBe('working');
});

test('each piece of work stands in one area, and what waits for its turn is quiet', () => {
  const all = [task(1, NEEDS), task(2), task(3, { state: 'ready' }), task(4, { open: false, state: 'done' }), task(5, { alert: 'red', state: 'needs-you' })];
  expect(keys(areasOf(cards(...all)))).toEqual({ needs: ['task 5', 'task 1'], working: ['task 2'], waiting: ['task 3'], older: ['task 4'] });
});

test('nothing changes its place while you point at the board', () => {
  const shown = areasOf(cards(task(1, NEEDS), task(2), task(3)));
  const held = holdAreas(shown, cards(task(1), task(2, NEEDS), task(4, NEEDS), task(5)));
  expect(keys(held)).toEqual({ needs: ['task 1'], working: ['task 2', 'gap of task 3'] });
  expect(held.large).toBe('needs');
  expect(held.areas.working[0]!.card!.status).toBe('Ready for you');
  expect(held.loose.map(({ key }) => key)).toEqual(['task 4', 'task 5']);
  // What came back after it was gone gets its old place.
  expect(keys(holdAreas(held, cards(task(3))))).toEqual({ needs: ['gap of task 1'], working: ['gap of task 2', 'task 3'] });
});

test('the area that is large stays large while you point at it, also when the first task begins to need you', () => {
  const held = holdAreas(areasOf(cards(task(1), task(2))), cards(task(1, NEEDS), task(2)));
  expect(held.large).toBe('working');
  expect(keys(held)).toEqual({ working: ['task 1', 'task 2'] });
});

test('a board without work has nothing to hold, so the first card gets its place at once', () => {
  expect(keys(holdAreas(areasOf([]), cards(task(1, NEEDS))))).toEqual({ needs: ['task 1'] });
});

test('one line says what is new while the places stand still', () => {
  const shown = areasOf(cards(task(1, NEEDS), task(2), task(3)));
  const news = (...tasks: TaskLine[]) => newsOf(holdAreas(shown, cards(...tasks)));
  expect(news(task(1, NEEDS), task(2), task(3))).toBe('');
  expect(news(task(1, NEEDS), task(2, NEEDS), task(3))).toMatch(/^1 more needs you\./);
  expect(news(task(1, NEEDS), task(2, NEEDS), task(3), task(4, NEEDS))).toMatch(/^2 more need you\./);
  expect(news(task(1, NEEDS), task(2), task(3), task(4))).toMatch(/^1 is new\./);
  // Older work is no news.
  expect(news(task(1, NEEDS), task(2), task(3), task(4, { open: false, state: 'done' }))).toBe('');
});

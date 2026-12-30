import { expect, test } from 'vitest';
import type { TaskLine } from '../api.ts';
import { layOutGraph, NODE } from './layout.ts';
import type { Tree } from '../shell/blocks.ts';
import { firstUp, graphOf, heldBy, type InOrder, reach, treesOf, waitingOf } from './links.ts';

const task = (id: number, after: number[] = [], more: Partial<TaskLine> = {}): TaskLine => ({
  id, title: `t${id}`, project: 'shop', team: 'Build', now: '', alert: 'grey', open: true, changedAt: id, state: 'ready', steps: [], heardAt: null, asks: false, untold: false, proven: null, decisions: 0, after, picture: null, wide: null, ...more,
});
const done = { open: false, state: 'done' } as const;
const gone = { open: false, state: 'abandoned' } as const;
const words = (of: TaskLine, ...others: TaskLine[]) => waitingOf(of, new Map(others.map((one) => [one.id, one])));

test('only linked tasks show, and an ended one only while an open one waits for it', () => {
  const { tasks } = graphOf([task(1, [], done), task(2, [1], done), task(3, [1]), task(4, [], { alert: 'amber' })]);
  expect(tasks.map(({ id }) => id)).toEqual([1, 3]);
});

test('a line says whether the earlier task is ready, open or abandoned', () => {
  const { links } = graphOf([task(1, [], done), task(2, [], { state: 'running' }), task(3, [], gone), task(4, [1, 2, 3])]);
  expect(links.map(({ from, kind }) => [from, kind])).toEqual([[1, 'ready'], [2, 'open'], [3, 'never']]);
});

test('why a task does not start, in words', () => {
  const running = { state: 'running' } as const;
  expect(words(task(9, [1]), task(1, [], running))?.text).toBe('Waiting for task 1');
  expect(words(task(9, [1, 2, 3]), task(1, [], running), task(2, [], running), task(3, [], done))?.text).toBe('Waiting for 2 tasks');
  expect(words(task(9, [1]), task(1, [], { state: 'needs-you', alert: 'red' }))).toEqual({ text: 'Waiting, task 1 stopped', short: 'Task 1 stopped', never: false });
  expect(words(task(9, [1, 2]), task(1, [], running), task(2, [], gone))).toEqual({ text: 'Task 2 was abandoned', short: 'Never starts', never: true });
  expect(words(task(9, [1]), task(1, [], done))).toBeNull();
  expect(words(task(9, [1], running), task(1, [], running))).toBeNull();
});

test('the reasons of the links say why it waits, but only for tasks that are not done', () => {
  const running = { state: 'running' } as const;
  const afterWhy = { 1: 'uses its new table', 2: 'shows its list.' };
  const waits = (after: number[], more: Partial<TaskLine> = {}) => task(9, after, { afterWhy, ...more });
  const one = { text: 'Waiting for task 1', short: 'After task 1', never: false, why: 'uses its new table', about: 'Waiting for task 1: uses its new table' };
  expect(words(waits([1]), task(1, [], running))).toEqual(one);
  expect(words(waits([1, 2]), task(1, [], running), task(2, [], done))).toEqual(one);
  expect(words(waits([1], { state: 'paused' }), task(1, [], running))).toEqual(one);
  expect(words(waits([1]), task(1, [], { state: 'needs-you', alert: 'red' }))).toEqual({ ...one, text: 'Waiting, task 1 stopped', short: 'Task 1 stopped' });
  expect(words(waits([1, 2]), task(1, [], running), task(2, [], running))).toMatchObject({
    text: 'Waiting for 2 tasks', why: 'Task 1: uses its new table. Task 2: shows its list', about: 'Waiting for 2 tasks. Task 1: uses its new table. Task 2: shows its list',
  });
  // Task 3 got its link before links had a reason.
  expect(words(waits([1, 3]), task(1, [], running), task(3, [], running))?.why).toBe('Task 1: uses its new table');
  expect(words(waits([3]), task(3, [], running))).toEqual({ text: 'Waiting for task 3', short: 'After task 3', never: false });
  expect(words(waits([1, 2]), task(1, [], running), task(2, [], gone))).toEqual({ text: 'Task 2 was abandoned', short: 'Never starts', never: true });
});

test('the task that frees the most work comes first, then red, then the oldest', () => {
  const graph = graphOf([
    task(1, [], { alert: 'red', state: 'needs-you' }), task(2, [], { alert: 'amber', state: 'your-turn' }), task(3, [2]), task(4, [3]), task(5, [3], done),
    task(6, [], { alert: 'amber', state: 'your-turn', changedAt: 0 }), task(7, [1]), task(8, [6]), task(9, [], { alert: 'red' }),
  ]);
  expect(firstUp(graph).map(({ task: { id }, held }) => [id, held])).toEqual([[2, 2], [1, 1], [6, 1]]);
  expect(heldBy(graph, 2).sort()).toEqual([3, 4]);
});

test('a circle in the data does not hang the page', () => {
  const graph = graphOf([task(1, [3]), task(2, [1]), task(3, [2]), task(4, [4])]);
  expect(graph.links).toHaveLength(2);
  expect(layOutGraph(graph).cards.size).toBe(3);
});

/** The same tasks and links every time, in three projects. */
function many(count: number, linksWanted: number): TaskLine[] {
  let seed = 7;
  const random = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
  const tasks = Array.from({ length: count }, (_, i) => task(i + 1, [], { project: `p${random(3)}` }));
  for (let left = linksWanted; left > 0;) {
    const to = 2 + random(count - 6);
    const from = 1 + random(to - 1);
    const { after } = tasks[to - 1]!;
    if (after.includes(from) || after.length > 3) continue;
    after.push(from);
    left--;
  }
  return tasks;
}

const cases: [string, TaskLine[]][] = [
  ['a chain', [task(1), task(2, [1]), task(3, [2]), task(4, [3])]],
  ['one before many', [task(1), task(2, [1]), task(3, [1]), task(4, [1])]],
  ['a link that skips a column', [task(1), task(2, [1]), task(3, [1, 2])]],
  ['links between projects', [task(1, [], { project: 'a' }), task(2, [1], { project: 'b' }), task(3, [1, 2], { project: 'c' }), task(4, [], { project: 'b' }), task(5, [], { project: 'b' })]],
  ['two crossing links', [task(1), task(2), task(3, [2]), task(4, [1]), task(5, [1, 2])]],
  ['14 tasks with 16 links', many(14, 16)],
  ['60 tasks with 90 links', many(60, 90)],
];

test.each(cases)('%s: nothing overlaps, and no line lies on a card or on a line of another task', (_, tasks) => {
  const graph = graphOf(tasks);
  const { cards, lines, lanes } = layOutGraph(graph);
  const boxes = [...cards].map(([id, { x, y }]) => ({ id, x, y, ...NODE }));
  expect(boxes).toHaveLength(graph.tasks.length);
  expect(boxes.flatMap((a, i) => boxes.slice(i + 1).filter((b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height))).toEqual([]);
  expect(boxes.every(({ x, y, width, height }) => lanes.some((lane) => y > lane.y && y + height < lane.y + lane.height && x > lane.x && x + width < lane.x + lane.width))).toBe(true);

  expect(lines).toHaveLength(graph.links.length);
  expect(lines.flatMap(({ points }) => points).every(({ x, y }) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);
  type Part = { from: number; x1: number; x2: number; y1: number; y2: number };
  const parts = lines.flatMap(({ from, points }) => points.slice(1).map((b, i): Part => {
    const a = points[i]!;
    return { from, x1: Math.min(a.x, b.x), x2: Math.max(a.x, b.x), y1: Math.min(a.y, b.y), y2: Math.max(a.y, b.y) };
  }));
  const behind = parts.flatMap((part) => boxes.filter((box) => part.x1 < box.x + box.width && box.x < part.x2 && part.y1 < box.y + box.height && box.y < part.y2 + 0.01));
  expect(behind).toEqual([]);
  const upright = (part: Part) => part.x1 === part.x2;
  const onEachOther = parts.flatMap((a, i) => parts.slice(i + 1).filter((b) => a.from !== b.from && upright(a) === upright(b) && (upright(a)
    ? Math.abs(a.x1 - b.x1) < 2 && a.y1 < b.y2 - 1 && b.y1 < a.y2 - 1
    : Math.abs(a.y1 - b.y1) < 2 && a.x1 < b.x2 - 1 && b.x1 < a.x2 - 1)).map((b) => [a, b]));
  expect(onEachOther).toEqual([]);
});

test('time runs to the right, also between projects', () => {
  const { cards } = layOutGraph(graphOf(many(60, 90)));
  for (const { from, to } of graphOf(many(60, 90)).links) expect(cards.get(from)!.x).toBeLessThan(cards.get(to)!.x);
});

test('a change of status changes no place', () => {
  const tasks = many(20, 18);
  const places = (all: TaskLine[]) => [...layOutGraph(graphOf(all)).cards];
  expect(places(tasks.map((one) => ({ ...one, state: 'running', alert: 'red' })))).toEqual(places(tasks));
});

test('as blocks, a task stands once, below the last one it waits for', () => {
  const drawn = ({ item: { task: { id }, also }, children }: Tree<InOrder>): unknown => [id, ...(also.length ? [{ also }] : []), ...children.map(drawn)];
  expect(treesOf(graphOf([task(1), task(2, [1]), task(3, [1, 2]), task(4), task(5, [4, 2])])).map(drawn)).toEqual([[1, [2, [3, { also: [1] }], [5, { also: [4] }]]], [4]]);
});

test('60 tasks with 90 links are placed at once', () => {
  const graph = graphOf(many(60, 90));
  const start = performance.now();
  layOutGraph(graph);
  expect(performance.now() - start).toBeLessThan(200);
});

test('a chain is what comes before and after, not the neighbours of neighbours', () => {
  const { links } = graphOf([task(1), task(2, [1]), task(3, [1]), task(4, [2])]);
  expect([...reach(links, 2, 'before'), ...reach(links, 2, 'after')]).toEqual([1, 4]);
});

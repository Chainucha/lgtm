import { expect, test } from 'vitest';
import { alertOf, showsUntold } from './alert.ts';
import { circleProblem } from './links.ts';
import { READY_MADE } from './ready-made.ts';
import { waitsFor } from './schedule.ts';
import { apply, createTask, describe, NotAllowed, type Part, type Task, type TaskEvent } from './task.ts';

const limits = { agentsAtOnce: 2, openTasksPerProject: () => 3 };
const DATABASE: Part = { id: 'p1', name: 'prices', risk: 'high', changesDatabase: true };

const play = (task: Task, ...events: TaskEvent[]) => events.reduce((t, event) => apply(t, event, 0), task);
const make = (id: number, after: number[] = [], parts: Part[] = [], at = 0) => {
  const task = createTask(id, { project: 'shop', title: `t${id}`, decisions: [], parts, loop: READY_MADE.build!, terminal: 't', place: { kind: 'normal', folder: 'C:/shop' } }, at);
  return after.length ? play(task, { kind: 'linked', after }) : task;
};
const start: TaskEvent = { kind: 'started' };
const done = (id: number): Task => ({ ...make(id), state: { kind: 'done' } });
const abandoned = (id: number) => play(make(id), { kind: 'abandoned', why: 'not needed' });
const wait = (task: Task, ...others: Task[]) => waitsFor(task, [task, ...others], limits, 0);

test('a circle is refused with the tasks in it', () => {
  const links: Record<number, number[]> = { 1: [], 2: [1], 3: [9, 2], 4: [1], 9: [] };
  const problem = (task: number, ...after: number[]) => circleProblem(task, after, (id) => links[id]!);
  expect(problem(1, 1)).toBe("Task 1 can't wait for itself");
  expect(problem(1, 2)).toBe("Task 2 already waits for task 1, so task 1 can't wait for task 2");
  expect(problem(1, 9, 3)).toBe("Task 3 already waits for task 1 (3 after 2, 2 after 1), so task 1 can't wait for task 3");
  expect(problem(4, 3)).toBeNull();
  expect(problem(3, 1, 4)).toBeNull();
});

test('a task waits until every task before it is done, and names the ones that are not', () => {
  const task = make(5, [1, 2, 3]);
  expect(wait(task, make(1), make(2), make(3))).toBe('tasks 1, 2 and 3');
  expect(wait(task, done(1), make(2), make(3))).toBe('tasks 2 and 3');
  expect(wait(task, done(1), done(2), make(3))).toBe('task 3');
  expect(wait(task, done(1), done(2), done(3))).toBeNull();
});

test('a task after an abandoned one needs you and says how to go on', () => {
  const task = make(5, [2, 3]);
  const others = [make(2), abandoned(3)];
  expect(wait(task, ...others)).toBe('task 3, which was abandoned. Run lgtm unlink 5 --after 3 to go on without it, or abandon this one too');
  expect(alertOf(task, 1000, 0, [task, ...others])).toBe('amber');
  expect(alertOf(task, 1000, 0, [task, make(2), make(3)])).toBe('grey');

  const free = play(task, { kind: 'unlinked', after: [3] });
  expect(wait(free, ...others)).toBe('task 2');
  expect(alertOf(free, 1000, 0, [free, ...others])).toBe('grey');
});

test('that your chat was not told never hides what really holds the task up', () => {
  const untold = (task: Task): Task => ({ ...task, message: { subject: '', body: '', at: 0, problem: 'closed' } });
  const stands = (task: Task, ...others: Task[]) => [alertOf(task, 1000, 5000, [task, ...others]), showsUntold(task, 1000, 5000, [task, ...others])];
  const agent = play(make(5), start);
  const heard = (heardAt: number, more = {}): Task => untold({ ...agent, state: { ...agent.state, heardAt, ...more } as Task['state'] });
  expect(stands(heard(4500))).toEqual(['amber', true]);
  expect(stands(heard(0))).toEqual(['red', false]);
  expect(stands(heard(4500, { waiting: true }))).toEqual(['amber', false]);
  expect(stands(untold(make(5, [3])), abandoned(3))).toEqual(['amber', false]);
  expect(stands(untold(make(5, [3])), make(3))).toEqual(['amber', true]);
});

test('a link added while a step runs holds only the next step', () => {
  const running = play(make(5), start);
  const linked = play(running, { kind: 'linked', after: [1] });
  expect(linked.state).toEqual(running.state);
  expect(alertOf(linked, 1000, 0, [linked, abandoned(1)])).toBe('grey');
  const next = play(linked, { kind: 'passed', run: 1, why: '', proof: [] });
  expect(next.step).toBe('do');
  expect(wait(next, make(1))).toBe('task 1');
});

test('the same link twice changes nothing, and an ended task takes no new one', () => {
  const task = make(5, [1]);
  expect(apply(task, { kind: 'linked', after: [1, 1] }, 0)).toBe(task);
  expect(apply(task, { kind: 'unlinked', after: [2] }, 0)).toBe(task);
  expect(play(task, { kind: 'linked', after: [2, 1, 2] }).after).toEqual([1, 2]);
  expect(() => apply(done(5), { kind: 'linked', after: [1] }, 0)).toThrow(NotAllowed);
});

test('the history names only the links that changed', () => {
  const task = make(5, [1]);
  const said = (event: TaskEvent) => describe(task, event, apply(task, event, 0))?.what;
  expect(said({ kind: 'linked', after: [1, 2, 3] })).toBe('Waits for tasks 2 and 3 from now on');
  expect(said({ kind: 'unlinked', after: [1, 2] })).toBe('No longer waits for task 1');
});

test('a task that waits for another lets that one change the database first', () => {
  const [first, second] = [make(1, [2], [DATABASE], 0), make(2, [], [DATABASE], 1)];
  expect(wait(second, first)).toBeNull();
  expect(wait(first, second)).toBe('task 2');
  // Its step already ran when the link came, so its change to the database counts until that step ends.
  const running = play(make(1, [], [DATABASE], 0), start, { kind: 'linked', after: [2] });
  expect(wait(second, running)).toBe('task 1, which also changes the database');
});

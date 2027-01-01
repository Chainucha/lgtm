import { expect, test } from 'vitest';
import type { Alert } from './alert.ts';
import { attemptIds, attemptsFrom, stateOfContest } from './contest.ts';
import { contested, looped } from './loop.ts';
import { READY_MADE } from './ready-made.ts';
import { createTask, type Task, type TaskState } from './task.ts';

const attempts = (...states: TaskState[]): Task[] =>
  attemptsFrom(4, states.map(() => '')).map((contest, i) => ({
    ...createTask(4 + i, { project: 'shop', title: 't', decisions: [], parts: [], loop: contested(READY_MADE.build!), chat: { id: 'mine', pid: 1 }, place: { kind: 'normal', folder: 'x' }, contest }, 1),
    state: states[i]!,
  }));
const READY: TaskState = { kind: 'your-turn', approved: [] };
const STOPPED: TaskState = { kind: 'needs-you', why: 'tests fail' };
const WORKS: TaskState = { kind: 'running', run: 1, given: true };
const ASKS: TaskState = { kind: 'running', run: 1, given: true, agent: { id: 'a', chat: 'a' }, asks: { open: [{ question: 'Which?', number: 1 }], heard: [] } };
const GONE: TaskState = { kind: 'abandoned', why: 'no' };
const alertOf = ({ state }: Task): Alert => (state.kind === 'needs-you' ? 'red' : state.kind === 'your-turn' || (state.kind === 'running' && state.asks) ? 'amber' : 'grey');

test.each<[string, TaskState[], string, Alert, number]>([
  ['both work', [WORKS, WORKS], '0 of 2 attempts are ready', 'grey', 4],
  ['one is ready and waits', [READY, WORKS], '1 of 2 attempts is ready', 'grey', 5],
  ['one stopped and waits', [STOPPED, WORKS], '0 of 2 attempts are ready', 'grey', 5],
  ['a question does not wait', [READY, ASKS], '1 of 2 attempts is ready', 'amber', 5],
  ['all are ready', [READY, READY], 'Ready for you to pick one', 'amber', 4],
  ['one is ready and one stopped', [STOPPED, READY], 'Ready for you to pick one. 1 of 2 attempts is ready', 'amber', 5],
  ['all stopped', [STOPPED, STOPPED], 'Both attempts stopped', 'red', 4],
  ['all three stopped', [STOPPED, STOPPED, STOPPED], 'All attempts stopped', 'red', 4],
  ['one of three ended', [GONE, READY, WORKS], '1 of 2 attempts is ready', 'grey', 6],
  ['none was picked', [GONE, GONE], 'You picked none of the attempts', 'grey', 4],
])('when %s', (_, states, words, alert, leads) => {
  const said = stateOfContest(attempts(...states), alertOf);
  expect([said.words, said.alert, said.leads.id]).toEqual([words, alert, leads]);
});

test('the numbers of the attempts follow each other', () => expect(attemptIds({ id: 4, of: 3 })).toEqual([4, 5, 6]));

test('only the work before your check moves to the builder, and there are no rounds', () => {
  const loop = contested({ ...READY_MADE.build!, steps: [...READY_MADE.build!.steps, { id: 'tell', name: 'Tell', who: 'main', hands_over: 'x', tries: 1 }] });
  expect(loop.steps.map(({ who }) => who)).toEqual(['tech-lead', 'builder', 'lgtm', 'you', 'code-reviewer', 'main']);
  expect(loop.rounds).toBeUndefined();
  expect(looped(READY_MADE.build!, 3).steps[1]!.who).toBe('builder');
});

import { expect, test } from 'vitest';
import type { PathLine } from '../../core/path.ts';
import type { Review } from '../api.ts';
import { standingOf, tasksIn } from './standing.ts';

const MINUTE = 60_000;
const NOW = 100 * MINUTE;
const line = (what: string, from: number, isNow = false): PathLine => ({ at: from, what, why: '', proof: [], go: isNow ? { step: 'do', from, went: 'now' } : null });
const stands = (more: Partial<Review>, who = 'main', asks = false) =>
  standingOf({ untold: false, now: '', alert: 'grey', state: 'running', heardAt: null, path: [line('', NOW - 19 * MINUTE, true)], steps: [{ name: 'Do', who, state: 'now' }], ...more }, asks, NOW);

test('work that goes on says who does it, for how long, and that you can leave it', () => {
  expect(stands({})).toEqual({ lead: 'Your terminal is at work, 19 min', text: 'You don’t need to do anything.', tone: 'grey' });
  expect(stands({}, 'tech-lead').lead).toBe('tech-lead is at work, 19 min');
  expect(stands({}, 'lgtm').lead).toBe('lgtm is at work, 19 min');
});

test('a step that your chat did not read yet is not at work', () => {
  expect(stands({ waitsForChat: true })).toEqual({ lead: 'Your chat gets this step when it is free', text: 'You don’t need to do anything.', tone: 'grey' });
  expect(stands({ waitsForChat: true, untold: true, alert: 'amber' }).lead).toBe('Your chat did not read the message yet');
});

test('an agent that has your answer coming says what it still waits for', () => {
  const now = 'Do waits for one of the 2 agents at work to finish';
  expect(stands({ now, answered: true }, 'builder')).toEqual({ lead: now, text: 'You don’t need to do anything.', tone: 'grey' });
});

test('what needs you never says that you can leave it', () => {
  expect(stands({ alert: 'red', heardAt: NOW - 22 * MINUTE }, 'tech-lead')).toEqual({ lead: 'Gone silent', text: 'Do, done by tech-lead, no sign of life for 22 min.', tone: 'red' });
  expect(stands({ alert: 'amber' }, 'code-reviewer')).toEqual({ lead: 'Waits in the terminal', text: '', tone: 'amber' });
  expect(stands({}, 'code-reviewer', true).lead).toBe('Waits in the terminal');
  const now = 'Your terminal stopped before Do was finished';
  expect(stands({ now, alert: 'amber', path: [line(now, NOW - 8 * MINUTE), line(now, 0, true)] })).toEqual({ lead: now, text: 'That was 8 min ago.', tone: 'amber' });
});

test('a task that stopped, waits or ended says that first, and its reason below', () => {
  expect(stands({ now: 'Stopped at Check. Failed: Tests. The adviser answered', alert: 'red', state: 'needs-you' })).toEqual({ lead: 'Stopped at Check', text: 'Failed: Tests', tone: 'red' });
  expect(stands({ now: 'Check waits for the checks of task 3', state: 'ready' })).toEqual({ lead: 'Check waits for the checks of task 3', text: 'You don’t need to do anything.', tone: 'grey' });
  expect(stands({ now: 'In the queue, place 2. It starts by itself when there is room', state: 'queued' })).toEqual({ lead: 'In the queue, place 2', text: 'It starts by itself when there is room.', tone: 'grey' });
  expect(stands({ now: 'Done and merged into main', state: 'done', steps: [] })).toEqual({ lead: 'Done and merged into main', text: '', tone: 'grey' });
});

test('finds the tasks that a sentence names', () => {
  expect(tasksIn('Do waits for tasks 3, 4 and 12')).toEqual([3, 4, 12]);
  expect(tasksIn('Check waits for the checks of task 3')).toEqual([3]);
  expect(tasksIn('Do starts next')).toEqual([]);
});

test('several agents at work are counted', () => {
  expect(stands({ agents: { of: 3, atWork: 2 } }, 'builder').lead).toBe('2 agents are at work, 19 min');
  expect(stands({ agents: { of: 3, atWork: 1 } }, 'builder').lead).toBe('builder is at work, 19 min');
});

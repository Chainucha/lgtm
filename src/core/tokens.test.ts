import { expect, test } from 'vitest';
import { alertOf } from './alert.ts';
import { withMerge } from './loop.ts';
import { READY_MADE } from './ready-made.ts';
import { apply, createTask, describe, NotAllowed, type Task, type TaskEvent } from './task.ts';
import { chatsAtWork } from './tokens.ts';

const loop = withMerge(READY_MADE.build!);
const make = () => createTask(1, { project: 'shop', title: 'Filter', decisions: [], parts: [], loop, terminal: 't', chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: 'C:/shop' } }, 0);
const play = (task: Task, ...events: TaskEvent[]) => events.reduce((now, event) => apply(now, event, 60_000), task);
const start: TaskEvent = { kind: 'started' };
const pass = (run: number): TaskEvent => ({ kind: 'passed', run, why: '', proof: [] });
const over: TaskEvent = { kind: 'over-limit', used: 16_200_000, limit: 15_000_000 };
const limit = (to: number | null): TaskEvent => ({ kind: 'limit-set', limit: to });
const agent = { id: 'a1', chat: 'agent chat' };

test('a task over its limit needs you before its next step, and says both numbers', () => {
  const task = play(make(), start, pass(1), over);
  expect(task).toMatchObject({ step: 'do', runs: 1, state: { kind: 'needs-you', unjudged: true, over: { used: 16_200_000, limit: 15_000_000 } } });
  expect((task.state as { why: string }).why).toBe('The task used 16.2 million weighted tokens, and its limit is 15 million');
  expect(alertOf(task, 60_000, 0, [task])).toBe('red');
});

test('the limit never cuts off a step that runs, and never stops a step of lgtm or yours', () => {
  const atCheck = play(make(), start, pass(1), start, pass(2));
  expect(atCheck.step).toBe('check');
  const atYou = play(atCheck, start, pass(3));
  expect(atYou.state.kind).toBe('your-turn');
  for (const task of [play(make(), start), atCheck, atYou]) expect(() => apply(task, over, 0)).toThrow(NotAllowed);
});

test('a higher limit or none lets the task go on at the same step, and keeps what failed before', () => {
  const failedOnce = play(make(), start, pass(1), start, pass(2), start, { kind: 'failed', run: 3, why: 'a test broke', proof: [] }, over);
  for (const to of [30_000_000, null]) {
    expect(play(failedOnce, limit(to))).toMatchObject({ step: 'do', state: { kind: 'ready' }, tokenLimit: to, fails: { check: 1 } });
  }
  expect(() => apply(failedOnce, limit(16_200_000), 0)).toThrow('The task used 16.2 million weighted tokens already, so choose a higher limit');
});

test('a limit for one task can also change while it does not stop, and that starts and stops nothing', () => {
  const running = play(make(), start);
  const task = play(running, limit(20_000_000));
  expect(task).toEqual({ ...running, tokenLimit: 20_000_000 });
  expect(play(task, limit(20_000_000))).toBe(task);
  const failed = play(make(), { kind: 'place-failed', why: 'no room' });
  expect(play(failed, limit(null)).state).toEqual(failed.state);
});

test('another try alone lets one step start, and the one after that asks again', () => {
  const again = play(make(), start, pass(1), over, { kind: 'retried', why: '' });
  expect(again).toMatchObject({ step: 'do', state: { kind: 'ready' }, oneMoreStep: true });
  expect(() => apply(again, over, 0)).toThrow(NotAllowed);
  const later = play(again, start, pass(2), start, pass(3), { kind: 'approved', parts: [] });
  expect(later).toMatchObject({ step: 'review', state: { kind: 'ready' } });
  expect(play(later, over).state.kind).toBe('needs-you');
});

test('the history says that the limit stopped the task, and what you did about it', () => {
  const ready = play(make(), start, pass(1));
  const stopped = play(ready, over);
  expect(describe(ready, over, stopped)).toMatchObject({ step: 'do', what: 'Do did not start, because the task is over its limit of tokens', why: 'The task used 16.2 million weighted tokens, and its limit is 15 million' });
  const words = (to: number | null) => describe(stopped, limit(to), play(stopped, limit(to)))?.what;
  expect([words(30_000_000), words(null)]).toEqual(['You set the limit of this task to 30 million weighted tokens', 'You removed the limit of tokens for this task']);
});

test('the chats at work are the agent of the step, your own while it does a step, and the adviser', () => {
  const running = play(make(), start);
  expect(chatsAtWork(running)).toEqual([]);
  const launched = play(running, { kind: 'launched', run: 1, agent });
  expect(chatsAtWork(launched)).toEqual([{ chat: 'agent chat', who: 'agent', run: 1, step: 'plan' }]);
  expect(chatsAtWork(play(launched, pass(1)))).toEqual([]);

  // Your chat can still be busy with something else until it has read that the step is its turn.
  const yours = play(launched, pass(1), start);
  expect(chatsAtWork(yours)).toEqual([]);
  expect(chatsAtWork(play(yours, { kind: 'given', run: 2 }))).toEqual([{ chat: 'mine', who: 'you', run: 2, step: 'do' }]);

  // lgtm does the checks itself, whatever else is written down.
  expect(chatsAtWork(play(make(), start, pass(1), start, pass(2), start, { kind: 'launched', run: 3, agent }))).toEqual([]);

  const asked = play(make(), start, pass(1), over, { kind: 'advice-asked' });
  expect(chatsAtWork(asked)).toEqual([]);
  expect(chatsAtWork(play(asked, { kind: 'advice-moved', ask: 1, errand: { at: 0, given: true, agent } }))).toEqual([{ chat: 'agent chat', who: 'adviser', run: 1, step: 'do' }]);
});

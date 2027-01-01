import { expect, test } from 'vitest';
import { alertOf } from './alert.ts';
import { looped, type Rounds, withMerge } from './loop.ts';
import { READY_MADE } from './ready-made.ts';
import { apply, createTask, describe, NotAllowed, type Task, type TaskEvent } from './task.ts';
import { chatsAtWork, limitFor } from './tokens.ts';
import { SUGGESTED_LIMIT } from './weigh.ts';

const loop = withMerge(READY_MADE.build!);
const make = () => createTask(1, { project: 'shop', title: 'Filter', decisions: [], parts: [], loop, chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: 'C:/shop' } }, 0);
const play = (task: Task, ...events: TaskEvent[]) => events.reduce((now, event) => apply(now, event, 60_000), task);
const start: TaskEvent = { kind: 'started' };
const pass = (run: number): TaskEvent => ({ kind: 'passed', run, why: '', proof: [] });
const over: TaskEvent = { kind: 'over-limit', used: 16_200_000, limit: 15_000_000 };
const limit = (to: number | null): TaskEvent => ({ kind: 'limit-set', limit: to });
const oneMore: TaskEvent = { kind: 'one-more-step' };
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

test('one more step may start over the limit, and the one after that asks again', () => {
  const again = play(make(), start, pass(1), over, oneMore);
  expect(again).toMatchObject({ step: 'do', state: { kind: 'ready' }, oneMoreStep: true });
  expect(() => apply(again, over, 0)).toThrow(NotAllowed);
  const later = play(again, start, pass(2), start, pass(3), { kind: 'approved', parts: [] });
  expect(later).toMatchObject({ step: 'review', state: { kind: 'ready' } });
  expect(play(later, over).state.kind).toBe('needs-you');
});

test('one more step is not used up when the usage limit or a crash ended it, and its own result does use it up', () => {
  const running = play(make(), start, pass(1), over, oneMore, start);
  for (const end of [{ kind: 'limit-hit', run: 2, until: 0 }, { kind: 'broke', run: 2, why: 'gone', proof: [] }, { kind: 'broke', run: 2, stop: true, why: 'no trust', proof: [] }] satisfies TaskEvent[]) {
    const ended = play(running, end);
    const again = ended.state.kind === 'needs-you' ? play(ended, { kind: 'retried', why: '' }) : ended;
    expect(() => apply(again, over, 60_000), end.kind).toThrow(NotAllowed);
    expect(apply(again, start, 999_999).state.kind).toBe('running');
  }
  for (const end of [pass(2), { kind: 'failed', run: 2, why: 'no', proof: [] }] satisfies TaskEvent[]) expect(play(running, end).oneMoreStep).toBeUndefined();
});

test('one more step keeps the failed tries, so a task that goes on failing still stops as failed', () => {
  const fail = (run: number): TaskEvent => ({ kind: 'failed', run, why: 'a test broke', proof: [] });
  const again = play(make(), start, pass(1), start, pass(2), start, fail(3), over, oneMore);
  expect(again.fails).toEqual({ check: 1 });
  const failed = play(again, start, pass(4), start, fail(5));
  expect(failed).toMatchObject({ step: 'check', state: { kind: 'needs-you', why: 'a test broke' } });
  expect(failed.state).not.toHaveProperty('over');
});

test('one more step is only for a task that stopped at the limit, and another try there needs a reason', () => {
  const stopped = play(make(), start, pass(1), over);
  for (const task of [make(), play(make(), start), play(make(), { kind: 'place-failed', why: 'no room' })]) expect(() => apply(task, oneMore, 0)).toThrow(NotAllowed);
  expect(() => apply(stopped, { kind: 'retried', why: '' }, 0)).toThrow(NotAllowed);
  expect(play(stopped, { kind: 'retried', why: 'smaller', change: true })).toMatchObject({ step: 'do', state: { kind: 'ready' }, oneMoreStep: true });
});

test('another limit in Settings changes what a stopped task says, or lets it go on', () => {
  const failedOnce = play(make(), start, pass(1), start, pass(2), start, { kind: 'failed', run: 3, why: 'a test broke', proof: [] }, over);
  expect(play(failedOnce, over)).toBe(failedOnce);
  const now: TaskEvent = { kind: 'over-limit', used: 16_200_000, limit: 16_000_000 };
  const lower = play(failedOnce, now);
  expect(lower.state).toMatchObject({ kind: 'needs-you', why: 'The task used 16.2 million weighted tokens, and its limit is 16 million', over: { limit: 16_000_000 } });
  // It stopped once, so the history has one line about it.
  expect(describe(failedOnce, now, lower)).toBeNull();
  for (const to of [30_000_000, null]) {
    const lifted: TaskEvent = { kind: 'limit-lifted', limit: to };
    const after = play(failedOnce, lifted);
    expect(after).toMatchObject({ step: 'do', state: { kind: 'ready' }, fails: { check: 1 } });
    expect(after.tokenLimit).toBeUndefined();
    expect(describe(failedOnce, lifted, after)?.what).toBe(to ? 'The limit is 30 million weighted tokens now, so the task goes on' : 'The limit is off now, so the task goes on');
  }
  expect(() => apply(play(make(), start), { kind: 'limit-lifted', limit: null }, 0)).toThrow(NotAllowed);
});

test('the history says that the limit stopped the task, and what you did about it', () => {
  const ready = play(make(), start, pass(1));
  const stopped = play(ready, over);
  expect(describe(ready, over, stopped)).toMatchObject({ step: 'do', what: 'Do did not start, because the task is over its limit of tokens', why: 'The task used 16.2 million weighted tokens, and its limit is 15 million' });
  const words = (to: number | null) => describe(stopped, limit(to), play(stopped, limit(to)))?.what;
  expect([words(30_000_000), words(null)]).toEqual(['You set the limit of this task to 30 million weighted tokens', 'You removed the limit of tokens for this task']);
  expect(describe(stopped, oneMore, play(stopped, oneMore))?.what).toBe('You let one more step run, although the task is over its limit of tokens');
});

test.each<[string, Rounds | undefined, number | null | undefined, number | undefined, number | null]>([
  ['the one of the task first', 'auto', 20_000_000, 8_000_000, 20_000_000],
  ['a lower one of the task too', 'auto', 1_000_000, 8_000_000, 1_000_000],
  ['then the one in Settings', 'auto', undefined, 8_000_000, 8_000_000],
  ['then the one that Settings suggests', 'auto', undefined, undefined, SUGGESTED_LIMIT],
  ['never none, whatever is stored', 'auto', null, undefined, SUGGESTED_LIMIT],
  ['none for a loop with a number', 5, undefined, undefined, null],
  ['none for a normal task', undefined, undefined, undefined, null],
  ['none when you removed it, also with one in Settings', 5, null, 8_000_000, null],
])('the limit that counts is %s', (_name, rounds, own, inSettings, counts) => {
  expect(limitFor({ loop: rounds === undefined ? {} : { rounds }, ...(own !== undefined && { tokenLimit: own }) }, inSettings)).toBe(counts);
});

test('a task on auto can get another limit, and never none', () => {
  const auto = { ...make(), loop: looped(READY_MADE.build!, 'auto') };
  for (const task of [auto, play(auto, start, pass(1), over)]) {
    expect(() => apply(task, limit(null), 0)).toThrow('Task 1 works in a loop on auto, and that always has a limit of tokens. Choose a higher one instead');
    expect(play(task, limit(30_000_000))).toMatchObject({ tokenLimit: 30_000_000, state: { kind: 'ready' } });
  }
  expect(play({ ...make(), loop: looped(READY_MADE.build!, 5) }, limit(null)).tokenLimit).toBeNull();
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

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { alertOf } from '../core/alert.ts';
import type { Place } from '../core/place.ts';
import { fakeHost } from '../host/fake.ts';
import { addReadyMadeTeams } from '../store/files.ts';
import { openStore, type Store } from '../store/store.ts';
import { createCommands } from './commands.ts';
import { createDriver } from './driver.ts';

const limits = { agentsAtOnce: 2, openTasksPerProject: 3 };
const PLAN = 'Use a query parameter.\n\nPART: low | Filter button\nPART: medium, database | Saved filters\n\n**LGTM: passed - covers both decisions**';

let home: string;
let store: Store;
let orca: ReturnType<typeof fakeHost>;
let place: Place;
let makePlace: () => Promise<void>;
let round: () => Promise<void>;
let lgtm: (...args: string[]) => Promise<string>;
let from: (terminal: string, ...args: string[]) => Promise<string>;

function connect() {
  store = openStore(join(home, 'lgtm.db'), { limits, secretsOf: () => [] });
  const driver = createDriver({ store, host: orca.host, limits, makePlace: () => makePlace() });
  // One round launches an agent and the next one gives it the work.
  round = async () => {
    await driver.round();
    if (store.openTasks().some(({ state }) => state.kind === 'running' && state.agent && !state.given)) await driver.round();
  };
  const command = createCommands({
    home, store, limits, stopAgent: orca.host.stopAgent,
    findProject: async () => ({ id: 'shop', project: { name: 'Shop', folder: 'C:/shop', team: 'build' }, isNew: false }),
    choosePlace: async () => place,
  });
  from = (terminal, ...args) => command({ args, cwd: 'C:/shop', terminal });
  lgtm = (...args) => from('main-1', ...args);
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-loop-'));
  addReadyMadeTeams(home);
  orca = fakeHost();
  place = { kind: 'normal', folder: 'C:/shop' };
  makePlace = async () => {};
  connect();
});
afterEach(() => {
  store.close();
  vi.useRealTimers();
});

const begin = () => lgtm('start', 'Filter the list', '--decision', 'Keep the filter in the link');

test('a task goes through Plan and Do, and each worker gets what it needs', async () => {
  expect(await begin()).toContain('Task 1 started in Shop');
  await round();
  expect(orca.newest()).toMatchObject({ role: 'tech-lead', folder: 'C:/shop' });
  const told = orca.newest().told[0]!;
  expect(told).toContain('Keep the filter in the link');
  expect(told).toContain('Task created: Filter the list');
  expect(told).toContain('LGTM: passed - why');

  orca.says(PLAN);
  await round();
  expect(orca.newest().closed).toBe(true);
  expect(store.task(1).parts).toMatchObject([
    { name: 'Filter button', risk: 'low' },
    { name: 'Saved filters', risk: 'high', changesDatabase: true },
  ]);

  await round();
  expect(orca.wakes).toEqual([{ terminal: 'main-1', subject: 'lgtm task 1: Do', body: 'Run: lgtm history 1' }]);
  const work = await lgtm('history', '1');
  expect(work).toContain('Use a query parameter.');
  expect(work).toContain('lgtm done 1 --run 2');
  expect(await lgtm('done', '1', '--run', '2', '--why', 'it filters', '--proof', 'npm test: 12 passed')).toContain('Saved. Task 1: Check');
});

test('every command that is run twice changes nothing the second time', async () => {
  await begin();
  await round();
  orca.says(PLAN);
  await round();
  await round();
  for (const args of [
    ['start', 'Filter the list'],
    ['ask', '1', 'Which colour?'],
    ['decide', '1', 'Blue'],
    ['done', '1', '--run', '2', '--why', 'it filters'],
    ['abandon', '1', '--why', 'not needed'],
  ]) {
    await lgtm(...args);
    const [task, history] = [store.task(1), store.history(1)];
    expect(await lgtm(...args)).toContain('Nothing changed');
    expect(store.task(1)).toEqual(task);
    expect(store.history(1)).toEqual(history);
  }
  expect(store.openTasks()).toEqual([]);
});

test('looking at a task from another terminal does not move it there', async () => {
  await begin();
  await round();
  await from('other', 'history', '1');
  await from('other', 'ports');
  orca.says(PLAN);
  await round();
  await round();
  expect(orca.wakes.map((wake) => wake.terminal)).toEqual(['main-1']);
});

test('trying again from another terminal moves the task there', async () => {
  await lgtm('start', 'Fix a typo', '--quick');
  orca.breaks('That terminal is closed');
  await round();
  await round();
  expect(store.task(1).state.kind).toBe('needs-you');
  orca.breaks(null);
  await from('other', 'retry', '1');
  await round();
  expect(orca.wakes.map((wake) => wake.terminal)).toEqual(['other']);
});

test('abandoning a task closes the agent that works on it', async () => {
  await begin();
  await round();
  expect(orca.newest().closed).toBe(false);
  await lgtm('abandon', '1', '--why', 'not needed');
  expect(orca.newest().closed).toBe(true);
});

test('abandoning a task while its agent opens closes that agent too', async () => {
  await lgtm('start', 'Coupons', '--decision', 'one coupon per order');
  const { startAgent } = orca.host;
  orca.host.startAgent = async (options) => {
    const agent = await startAgent(options);
    await lgtm('abandon', '1', '--why', 'not needed');
    return agent;
  };
  await round();
  await round();
  expect(orca.newest().closed).toBe(true);
});

test('a new server goes on with the agent that was already at work', async () => {
  await begin();
  await round();
  store.close();
  connect();
  orca.says(PLAN);
  await round();
  expect(orca.agents()).toHaveLength(1);
  expect(store.task(1).step).toBe('do');
});

test('a second try of Do shows the plan and what went wrong', async () => {
  await begin();
  await round();
  orca.says(PLAN);
  await round();
  await round();
  await lgtm('done', '1', '--run', '2', '--why', 'the button does nothing', '--proof', 'clicked it', '--failed');
  await round();
  const work = await lgtm('history', '1');
  expect(work).toContain('Use a query parameter.');
  expect(work).toMatch(/Sent back because: Do failed, try 1 of 2\s+the button does nothing\s+clicked it/);
});

test('an agent that stops twice hands the task to you', async () => {
  await begin();
  for (let i = 0; i < 2; i++) {
    await round();
    orca.becomes('gone');
    await round();
  }
  expect(store.task(1).state).toEqual({ kind: 'needs-you', why: 'tech-lead stopped before it was finished' });
  expect(await lgtm('retry', '1')).toContain('Trying again');
});

test('a usage limit waits for its end and is not a failed try', async () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 26, 2, 0), toFake: ['Date'] });
  await begin();
  await round();
  orca.says("You've hit your 5-hour limit · resets 6:50am (Asia/Bangkok)");
  await round();
  await round();
  expect(store.task(1)).toMatchObject({ state: { kind: 'paused', until: new Date(2026, 11, 26, 6, 50).getTime() }, fails: {} });
  expect(orca.agents()).toHaveLength(1);
  vi.setSystemTime(new Date(2026, 11, 26, 6, 50));
  await round();
  expect(orca.agents()).toHaveLength(2);
});

test('an agent without a result is asked once more, then it counts as failed', async () => {
  await begin();
  await round();
  orca.says('I had a look.');
  await round();
  expect(orca.newest().told[1]).toContain('no LGTM line');
  orca.says('Still looking.');
  await round();
  expect(store.history(1).at(-1)).toMatchObject({ went: 'badly', why: 'tech-lead gave no result', proof: ['Still looking.'] });
});

test('an answer that was cut off is asked for once more, shorter', async () => {
  await begin();
  await round();
  orca.says(`LGTM: passed - ok\n${'x'.repeat(8000)}`, true);
  await round();
  expect(orca.newest().told[1]).toContain('too long');
  orca.says(PLAN);
  await round();
  expect(store.task(1).step).toBe('do');
});

test('an agent that waits for a permission, and a question, are shown in amber', async () => {
  await begin();
  await round();
  orca.becomes('waiting');
  await round();
  expect(alertOf(store.task(1), 1e9, Date.now())).toBe('amber');
  expect(await lgtm('history', '1')).toContain('waits for you');
  orca.becomes('working');
  await round();
  expect(alertOf(store.task(1), 1e9, Date.now())).toBe('grey');
  await lgtm('ask', '1', 'Which colour?');
  expect(alertOf(store.task(1), 1e9, Date.now())).toBe('amber');
});

test('an agent that asks whether you trust the folder waits for you and is not a failed try', async () => {
  orca.starts('waiting');
  await begin();
  for (let i = 0; i < 5; i++) await round();
  expect(orca.agents()).toHaveLength(1);
  expect(orca.newest().told).toEqual([]);
  expect(store.task(1).fails).toEqual({});
  expect(alertOf(store.task(1), 1e9, Date.now())).toBe('amber');
  orca.starts('ready');
  await round();
  expect(orca.newest().told).toHaveLength(1);
  expect(alertOf(store.task(1), 1e9, Date.now())).toBe('grey');
});

test('an agent that does not start within a minute counts as failed', async () => {
  vi.useFakeTimers({ now: 0, toFake: ['Date'] });
  orca.starts('starting');
  await begin();
  await round();
  expect(store.task(1).state.kind).toBe('running');
  vi.setSystemTime(60_000);
  await round();
  expect(store.history(1).at(-1)).toMatchObject({ went: 'badly', why: 'tech-lead did not start within a minute' });
  expect(orca.newest().closed).toBe(true);
});

test('when Orca is not there the task stops after two tries and says why', async () => {
  await begin();
  orca.breaks('The orca command was not found');
  await round();
  await round();
  expect(store.task(1).state).toEqual({ kind: 'needs-you', why: 'The orca command was not found' });
});

test('a task with its own copy starts when the copy is ready, and other tasks go on meanwhile', async () => {
  place = { kind: 'copy', folder: 'C:/shop.worktrees/task-1', branch: 'lgtm/task-1', address: 'task-1.localhost', firstPort: 4600 };
  let ready = () => {};
  makePlace = () => new Promise((resolve) => (ready = resolve));
  await begin();
  const copying = round();
  place = { kind: 'normal', folder: 'C:/shop' };
  await lgtm('start', 'Another');
  await round();
  expect(orca.agents().map((agent) => agent.folder)).toEqual(['C:/shop']);
  ready();
  await copying;
  await round();
  expect(orca.newest().folder).toBe('C:/shop.worktrees/task-1');
  expect(orca.newest().told[0]).toContain('http://task-1.localhost:4600');
});

test('a copy that can not be made needs you, and is tried again when you say so', async () => {
  place = { kind: 'copy', folder: 'x', branch: 'x', address: 'x', firstPort: 4600 };
  makePlace = async () => Promise.reject(new Error('disk full'));
  await begin();
  await round();
  expect(store.task(1).state).toEqual({ kind: 'needs-you', why: 'disk full' });
  makePlace = async () => {};
  await lgtm('retry', '1');
  await round();
  await round();
  expect(orca.agents()).toHaveLength(1);
});

test.each([
  [['start'], 'title'],
  [['done', '1'], '--run'],
  [['done', '1', '--run', '1', '--why', 'x'], 'the work of tech-lead'],
  [['history', 'abc'], 'number of the task'],
  [['history', '9'], 'no task 9'],
  [['start', 'x', '--nope'], '--nope'],
  [['start', 'x', '--part', 'huge | y'], 'Write a part as'],
])('lgtm %j explains the mistake', async (args, message) => {
  await begin();
  await round();
  await expect(lgtm(...args)).rejects.toThrow(message);
});

test('an unknown command shows all commands', async () => {
  for (const args of [[], ['help'], ['constructor']]) expect(await lgtm(...args)).toContain('lgtm ports');
});

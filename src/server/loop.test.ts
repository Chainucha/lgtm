import { appendFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { NOTHING_KNOWN } from '../core/brief.ts';
import { alertOf } from '../core/alert.ts';
import { type How, NeedsWork, NeedsYou, type Strategy, type Then } from '../core/landing.ts';
import { quick, workStep } from '../core/loop.ts';
import { answerWords } from '../core/message.ts';
import { FIRST_MODELS } from '../core/models.ts';
import type { Found } from '../core/risky.ts';
import type { CheckResult, Evidence, ShowsResult } from '../core/proof.ts';
import { apply, questionOf, RETRY_AFTER_MS, type Task } from '../core/task.ts';
import type { Place } from '../core/place.ts';
import { fakeHost, settled } from '../host/fake.ts';
import { AgentGone, HostError, NotTrusted } from '../host/host.ts';
import { addReadyMadeTeams, readTeam } from '../store/files.ts';
import { openStore, type Store } from '../store/store.ts';
import { readTeamFiles, saveTeam } from '../store/teams.ts';
import { createCommands } from './commands.ts';
import { createDriver, type TestedTogether } from './driver.ts';
import { fakeSwarmFolders } from './fake-swarm.ts';
import { createFacts } from './facts.ts';
import type { Landed, Landings, Tell } from './landings.ts';
import { createModels } from './models.ts';
import { createPost } from './post.ts';
import type { From } from './start-from.ts';
import { createQueue, type Queue } from './queue.ts';
import { createTokens, SETTLED_MS, type TokenCounter } from './tokens.ts';

const limits = { agentsAtOnce: 2, openTasksPerProject: () => 3 };
const PLAN = 'Use a query parameter.\n\nPART: low | Filter button\nPART: medium, database | Saved filters\n\n**LGTM: passed - covers both decisions**';

const MERGED: Landed = { state: 'merged', into: 'main' };

let home: string;
let store: Store;
let orca: ReturnType<typeof fakeHost>;
let place: Place;
let makePlace: () => Promise<void>;
let check: (task: Task, run: number, signal: AbortSignal) => Promise<Evidence>;
let version: string;
let mergeBy: Strategy;
let pullRequest: { then: Then; how: How };
let leftOut: string[];
let testTogether: (task: Task, commit: string, run: number) => Promise<TestedTogether>;
let merge: (task: Task, tested: string, isWanted: () => boolean, tell: Tell) => Promise<Landed>;
let look: Landings['look'];
let mergeThere: Landings['mergeThere'];
/** The tasks whose normal folder went back to main. */
let left: number[];
let queue: Queue;
let watchOrigin: () => Promise<void>;
let worksOn: (task: number) => boolean;
let removeCopy: () => void;
/** LGTM_MODEL. */
let forced: string | undefined;
/** The models in the files of the agents. */
let inFiles: Record<string, string>;
let findRisky: () => Promise<Found[]>;
let tokens: TokenCounter;
/** The limit of tokens in Settings. */
let tokenLimit: number | undefined;
/** Asking for a project that lgtm doesn't know saves it. */
let projectsAsked: number;
/** What lgtm finds in the folder where a task is started. */
let startsFrom: From;
let round: () => Promise<void>;
let lgtm: (...args: string[]) => Promise<string>;
let from: (terminal: string, ...args: string[]) => Promise<string>;
let fromChat: (pid: number, ...args: string[]) => Promise<string>;
/** What the post does in one round of the server. */
let deliver: () => Promise<void>;

function connect() {
  store = openStore(join(home, 'lgtm.db'), { limits, secretsOf: () => [] });
  const post = createPost({ store, runs: orca.runs });
  deliver = post.round;
  queue = createQueue({ store, limits, folderOf: () => 'C:/shop', choosePlace: async () => place, oneAtATime: (work) => work() });
  const models = createModels({ task: store.task, list: () => FIRST_MODELS, forced, inFile: (_, agent) => inFiles[agent] ?? null, newestCommit: async () => 'c1', foundIn: () => findRisky() });
  tokens = createTokens({ store, folders: () => [home], limit: () => tokenLimit });
  const driver = createDriver({ swarm: fakeSwarmFolders(), store, tokens, host: orca.host, post, chats: orca.chats, limits, letIn: queue.letIn, makePlace: () => makePlace(), check: (...work) => check(...work), versionOf: async () => version, commitOf: async () => 'c1', baseOf: async (_, base) => base, testTogether: (task, commit, run) => testTogether(task, commit, run), merge: (...work) => merge(...work), origin: { look: (task) => look(task), mergeThere: (task, isWanted) => mergeThere(task, isWanted), follow: async () => 'The work is in main at origin', leave: async ({ id }) => void left.push(id) }, proofOf: () => 'C:/proof', factsOf: createFacts(() => ({ name: 'Shop', folder: 'C:/shop' })), isInstalled: () => true, knownFor: () => NOTHING_KNOWN, testsOf: async () => null, leftOut: async () => leftOut, models });
  ({ watchOrigin, worksOn } = driver);
  // The hooks that waited lost their lgtm, so they ask again.
  orca.hangsUp();
  round = async () => {
    await driver.round();
    await orca.hears(post.listen, (pid, id) => fromChat(pid, 'history', id));
    await post.round();
    await settled();
    // A problem counts at the second look.
    await post.round();
  };
  const command = createCommands({
    home, store, post, limits, stopWork: driver.stop, versionOf: async () => version, leftOut: async () => leftOut, removeCopy: async () => removeCopy(),
    startFrom: async () => startsFrom, targetOf: async ({ target = 'main' }) => target,
    findProject: async () => (projectsAsked++, { id: 'shop', project: { name: 'Shop', folder: 'C:/shop', team: 'build', checks: [], env_files: 'leave' as const, merge: mergeBy, pull_request: pullRequest, open_tasks_per_project: 3, silent_minutes: 10 }, isNew: false }),
    choosePlace: async () => place,
    knownFor: () => NOTHING_KNOWN, askAdviser: (id) => store.record(id, { kind: 'advice-asked' }), isInstalled: () => true, readTasks: () => '', models, tokens,
  });
  // Every start needs a handover, and only its own tests are about that.
  const told = (args: string[]) => (args[0] === 'start' && !args.includes('--handover') ? [...args, '--handover', 'Nothing was rejected'] : args);
  from = (terminal, ...args) => command({ args: told(args), cwd: 'C:/shop', terminal, claude: orca.pidIn(terminal) });
  fromChat = (claude, ...args) => command({ args: told(args), cwd: 'C:/shop', terminal: null, claude });
  lgtm = (...args) => from('main-1', ...args);
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-loop-'));
  addReadyMadeTeams(home);
  orca = fakeHost();
  for (const terminal of ['main-1', 'other', 'new-terminal']) orca.opens(terminal);
  place = { kind: 'normal', folder: 'C:/shop' };
  limits.agentsAtOnce = 2;
  makePlace = async () => {};
  version = 'v1';
  mergeBy = 'hand';
  pullRequest = { then: 'you', how: 'merge' };
  look = async () => ({ state: 'merged' });
  left = [];
  mergeThere = async () => ({ state: 'merged' });
  leftOut = [];
  projectsAsked = 0;
  startsFrom = { into: 'main', main: 'main', leaves: [], numbered: 0 };
  testTogether = async (task, commit, run) => ({ state: 'tested', into: 'main', commit: `${commit} on main ${task.id}`, evidence: seen(run) });
  merge = async () => MERGED;
  removeCopy = () => {};
  forced = undefined;
  tokenLimit = undefined;
  inFiles = {};
  findRisky = async () => [];
  check = async (task, run) => seen(run, task.shows.map((shows) => ({ ...shows, result: 'passed', note: '', pictures: [] })));
  connect();
});
afterEach(() => {
  store.close();
  vi.useRealTimers();
});

const seen = (run: number, shows: ShowsResult[] = [], ok = true): Evidence => {
  const tests: CheckResult = { name: 'Tests', command: 'npm test', ok, seconds: 1, log: '1-tests.log', end: ok ? 'all good' : 'expected 1, got 2' };
  return { run, at: 0, version, steady: true, checks: [tests], shows };
};

const begin = () => lgtm('start', 'Filter the list', '--decision', 'Keep the filter in the link');
/** Moves the clock, so a test doesn't wait for a pause. */
const later = (ms: number) => vi.useFakeTimers({ now: Date.now() + ms, toFake: ['Date'] });

test('a task takes the team by its file or its name, and a wrong name gets the list', async () => {
  await lgtm('start', 'One', '--team', 'design');
  await lgtm('start', 'Two', '--team', 'Research');
  expect(store.openTasks().map(({ team }) => team)).toEqual(['Design', 'Research']);
  await expect(lgtm('start', 'Three', '--team', 'nope')).rejects.toThrow('There is no team "nope". The teams are build, design, research');
});

test('a task goes through Plan and Do, and each worker gets what it needs', async () => {
  expect(await begin()).toContain('Task 1 started in Shop');
  await round();
  expect(orca.newest()).toMatchObject({ role: 'tech-lead', folder: 'C:/shop', title: 'lgtm 1 Plan' });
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
  expect(await lgtm('done', '1', '--run', '2', '--why', 'it filters', '--not-done', 'nothing', '--proof', 'npm test: 12 passed')).toContain('Saved. Task 1: Check');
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
    ['decide', '1', 'Dark blue', '--under', '1'],
    ['decide', '1', 'Blue', '--under', '1'],
    ['start', 'Another', '--after', '1 | uses it'],
    ['start', 'A third'],
    ['link', '2', '--after', '3 | uses it', '--after', '1 | uses it'],
    ['unlink', '2', '--after', '3'],
    ['link', '2', '--after', '3 | uses it'],
    ['unlink', '2', '--after', '3', '--after', '1'],
    ['part', '1', '2'],
    ['part', '1', '2', '--done'],
    ['done', '1', '--run', '2', '--why', 'it filters', '--not-done', 'nothing'],
    ...['1', '2', '3'].map((id) => ['abandon', id, '--why', 'not needed']),
  ]) {
    await lgtm(...args);
    const all = () => store.recentTasks().map(({ task }) => ({ task, history: store.history(task.id) }));
    const before = all();
    expect(await lgtm(...args)).toContain('Nothing changed');
    expect(all()).toEqual(before);
  }
  expect(store.openTasks()).toEqual([]);
});

/** The terminal has a task with two parts at Do. */
async function atDoWithParts() {
  await begin();
  await round();
  orca.says('PART: low | Filter button\nPART: low, after 1 | Saved filters\nLGTM: passed - ok');
  await round();
  await round();
}

test('the terminal says which part it works on, and that adds nothing to the history', async () => {
  await atDoWithParts();
  const history = store.history(1);
  vi.useFakeTimers({ now: 1_000, toFake: ['Date'] });
  expect(await lgtm('part', '1', '1')).toBe('Saved. Task 1: Do is being done by the main terminal.');
  vi.setSystemTime(2_000);
  await lgtm('part', '1', '1', '--done');
  await lgtm('part', '1', '2', '--done');
  expect(store.task(1).partWork).toEqual({ p1: { startedAt: 1_000, doneAt: 2_000 }, p2: { doneAt: 2_000 } });
  vi.setSystemTime(3_000);
  await lgtm('part', '1', '1');
  expect(store.task(1).partWork!.p1).toEqual({ startedAt: 3_000 });
  expect(store.history(1)).toEqual(history);
});

test('a part that does not exist, or a step that is not of the terminal, is refused and saves nothing', async () => {
  await begin();
  await round();
  await expect(lgtm('part', '1', '1')).rejects.toThrow('Task 1 is at "Plan", and your terminal has no step to do there');
  orca.says(PLAN);
  await round();
  await round();
  for (const number of ['0', '3']) await expect(lgtm('part', '1', number)).rejects.toThrow(`Task 1 has no part ${number}. Give a number from 1 to 2`);
  for (const args of [[], ['two']]) await expect(lgtm('part', '1', ...args)).rejects.toThrow('Give the number of the part: lgtm part 3 2');
  expect(store.task(1)).not.toHaveProperty('partWork');
});

test('the terminal reads the numbers and the order of the parts, and how to say who works on which', async () => {
  await atDoWithParts();
  const told = await lgtm('history', '1');
  expect(told).toContain('1. Filter button (low risk)\n2. Saved filters (low risk, after 1)');
  expect(told).toContain('lgtm part 1 1 --done');
  expect(told).toContain('Start the description of each helper you use with "lgtm 1/1:"');
});

/** Takes a quick task from Do to done, with your yes in between. */
async function finishQuick(id: number) {
  await round();
  await lgtm('done', String(id), '--run', '1', '--why', 'it works', '--not-done', 'nothing');
  await round();
  store.record(id, { kind: 'approved', parts: [] });
}

test('a link without a reason of your own is refused, and nothing is saved', async () => {
  await lgtm('start', 'One', '--quick');
  await lgtm('start', 'Two', '--quick');
  const all = () => store.recentTasks().map(({ task }) => ({ task, history: store.history(task.id) }));
  const [before, asked] = [all(), projectsAsked];
  for (const link of ['1', '1 |', '1 | what it needs from task 1']) {
    for (const args of [['start', 'Three', '--after', link], ['link', '2', '--after', link]]) {
      await expect(lgtm(...args), args.join(' ')).rejects.toThrow(`--after "1 | what it needs from task 1", not "${link}"`);
    }
  }
  expect(all()).toEqual(before);
  expect(projectsAsked).toBe(asked);

  expect(await lgtm('link', '2', '--after', '1 | uses its new table')).toBe('Saved. Task 2: Do waits for task 1.');
  expect(await lgtm('history', '2')).toContain('Waits for task 1 from now on. uses its new table');
});

test('a task that waits for another starts by itself when that one is done', async () => {
  await lgtm('start', 'Saved filters', '--quick');
  expect(await lgtm('start', 'Share a filter', '--quick', '--after', '1 | uses it')).toContain('Task 2 started in Shop: Do waits for task 1.');
  await round();
  await round();
  expect(orca.wakes.map(({ subject }) => subject)).toEqual(['lgtm task 1: Do']);
  expect(await lgtm('history', '2')).toContain('Now: Do waits for task 1\n');

  await finishQuick(1);
  expect(store.task(1).state.kind).toBe('done');
  await round();
  expect(orca.wakes.map(({ subject }) => subject)).toEqual(['lgtm task 1: Do', 'lgtm task 2: Do']);
  expect(await lgtm('history', '2')).toContain('lgtm done 2 --run 1');
});

test('a waiting task goes on after a new server, also when the task before it ended meanwhile', async () => {
  await lgtm('start', 'One', '--quick');
  await lgtm('start', 'Two', '--quick', '--after', '1 | uses it');
  await finishQuick(1);
  store.close();
  connect();
  await round();
  expect(orca.wakes.at(-1)!.subject).toBe('lgtm task 2: Do');
});

test('a task after an abandoned one says how to go on, and starts when the link is gone', async () => {
  for (const title of ['One', 'Two']) await lgtm('start', title, '--quick');
  await lgtm('link', '2', '--after', '1 | uses it');
  await lgtm('abandon', '1', '--why', 'not needed');
  await round();
  expect(orca.wakes).toEqual([]);
  expect(await lgtm('history', '2')).toContain('Do waits for task 1, which was abandoned. Run lgtm unlink 2 --after 1 to go on without it, or abandon this one too');
  expect(await lgtm('unlink', '2', '--after', '1')).toBe('Saved. Task 2: Do starts next.');
  await round();
  expect(orca.wakes.map(({ subject }) => subject)).toEqual(['lgtm task 2: Do']);
});

test('a link to a running task lets its step finish and holds the next one', async () => {
  await begin();
  await lgtm('start', 'Another');
  await round();
  expect(await lgtm('link', '2', '--after', '1 | uses it')).toBe("Saved. Task 2: Plan is being done by tech-lead (Claude's own default). The next step waits for task 1.");
  orca.says(PLAN);
  await round();
  await round();
  expect(store.task(2)).toMatchObject({ step: 'do', state: { kind: 'ready' }, fails: {} });
  expect(await lgtm('history', '2')).toContain('Now: Do waits for task 1\n');
});

test('checks at work go on when a link comes in between', async () => {
  let finish = () => {};
  check = (_task, run) => new Promise((resolve) => (finish = () => resolve(seen(run))));
  await untilCheck();
  await lgtm('start', 'Another');
  const working = round();
  await vi.waitFor(() => expect(store.task(1).state.kind).toBe('running'));
  expect(await lgtm('link', '1', '--after', '2 | uses it')).toContain('Check is being done by lgtm. The next step waits for task 2');
  finish();
  await working;
  expect(store.task(1).state.kind).toBe('your-turn');
});

test('the copy for a waiting task is made when its turn comes, so it has the latest code', async () => {
  let made = 0;
  makePlace = async () => void made++;
  await lgtm('start', 'One', '--quick');
  place = { kind: 'copy', folder: 'C:/shop.worktrees/task-2', branch: 'lgtm/task-2', address: 'task-2.localhost', firstPort: 4600 };
  await lgtm('start', 'Two', '--quick', '--after', '1 | uses it');
  await finishQuick(1);
  expect(made).toBe(0);
  await round();
  await round();
  expect(made).toBe(1);
  expect(orca.wakes.at(-1)!.subject).toBe('lgtm task 2: Do');
});

test('a running task keeps the loop it started with, and the next task gets the edited one', async () => {
  await begin();
  await round();
  const before = store.task(1).loop;
  const team = readTeam(home, 'build');
  const [plan, work, checked, yours] = team.steps;
  const { version } = readTeamFiles(home).find(({ id }) => id === 'build')!;
  saveTeam(home, 'build', version, { name: 'Short', adviser: true, steps: [{ ...plan, who: 'boss' }, { ...work, name: 'Build it' }, yours] });

  store.close();
  connect();
  expect(store.task(1)).toMatchObject({ team: 'Build', loop: before });
  orca.says(PLAN);
  await round();
  await round();
  expect(await lgtm('done', '1', '--run', '2', '--why', 'it filters', '--not-done', 'nothing')).toContain(`Task 1: ${checked!.name}`);
  expect(store.task(1).loop.steps.map(({ name }) => name)).toEqual(['Plan', 'Do', 'Check', 'You check', 'Code review']);

  expect(await lgtm('start', 'Sort the list')).toContain("Steps: Plan (Claude's own default), Build it, You check.");
  expect(store.task(2)).toMatchObject({ team: 'Short' });
  await round();
  expect(orca.newest().role).toBe('boss');
  expect(store.task(1).loop).toEqual(before);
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
  await untilCheck();
  check = async () => Promise.reject(new Error('The disk is full'));
  await round();
  later(RETRY_AFTER_MS);
  await round();
  expect(store.task(1).state.kind).toBe('needs-you');
  await from('other', 'retry', '1', '--why', 'use less');
  await round();
  expect(orca.wakes.at(-1)).toMatchObject({ terminal: 'other', subject: 'lgtm task 1: Do' });
});

test('an agent that leaves a command running ends its step with its result', async () => {
  await begin();
  await round();
  // It can wait for its own tests, so a reminder would come too early.
  orca.rests('The tests run in the background. I wait for them.');
  await round();
  expect(orca.newest()).toMatchObject({ told: [expect.anything()], closed: false });
  expect(store.task(1).state.kind).toBe('running');
  orca.rests(PLAN);
  await round();
  expect(store.task(1).step).toBe('do');
  expect(orca.newest().closed).toBe(true);
});

test('an agent that hits the usage limit pauses its task, also while a command of it runs', async () => {
  await begin();
  await round();
  orca.rests("You've hit your 5-hour limit · resets 6:50am (Asia/Bangkok)");
  await round();
  expect(store.task(1).state.kind).toBe('paused');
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

test('a follow-up decision hangs under the one it came from, and the next agent sees that', async () => {
  await lgtm('start', 'Filter the list', '--decision', 'Keep the filter in the link', '--decision', 'under 1 | One link holds several genres\nin any order');
  await round();
  expect(orca.newest().told[0]).toContain('1. Keep the filter in the link\n2. One link holds several genres (follows from 1)\nin any order\n');

  await lgtm('decide', '1', 'An unknown genre shows', '--under', '2', 'all games');
  await lgtm('decide', '1', 'Leave --force out', '--now');
  expect(store.task(1).decisions).toMatchObject([{ id: 'd1' }, { after: 'd1' }, { text: 'An unknown genre shows all games', after: 'd2' }, { text: 'Leave --force out --now' }]);
  expect(store.task(1).decisions[3]).not.toHaveProperty('after');
  const history = await lgtm('history', '1');
  expect(history).toContain('\n3. An unknown genre shows all games (follows from 2)\n4. Leave');
  expect(history).toContain('- You decided, following from 2: An unknown genre shows all games');
});

test.each([
  [['--decision', 'a', '--decision', 'under 2 | b'], "Decision 2 can't follow from itself"],
  [['--decision', 'under 2 | a', '--decision', 'b'], "Decision 1 was made before decision 2, so it can't follow from it"],
  [['--decision', 'a', '--decision', 'under 0 | b'], 'There is no decision 0'],
  [['--decision', 'under one | a'], 'Write a decision as "text", "under 1 | text"'],
])('a start with a wrong parent is refused: %j', async (args, problem) => {
  await expect(lgtm('start', 'Filter', ...args)).rejects.toThrow(problem);
  expect(store.openTasks()).toEqual([]);
});

test('a wrong --under is refused in words and saves nothing', async () => {
  await begin();
  for (const [args, problem] of [
    [['Blue', '--under', '7'], 'Task 1 has no decision 7. Give a number from 1 to 1'],
    [['Blue', '--under'], 'Give the number of an earlier decision'],
    [['Blue', '--under=x'], 'Give the number of an earlier decision'],
    [['Keep the filter in the link', '--under=1'], "Decision 1 can't follow from itself"],
  ] as const) await expect(lgtm('decide', '1', ...args)).rejects.toThrow(problem);
  expect(store.task(1).decisions).toHaveLength(1);
});

async function untilCheck(...shows: string[]) {
  await begin();
  await round();
  orca.says(PLAN);
  await round();
  await round();
  await lgtm('done', '1', '--run', '2', '--why', 'it works', '--not-done', 'nothing', ...shows.flatMap((line) => ['--shows', line]));
}

test('only the folder of an ended task can be removed, and unsaved work keeps it', async () => {
  place = { kind: 'copy', folder: 'C:/shop.worktrees/task-1', branch: 'lgtm/task-1', address: 'task-1.localhost', firstPort: 4600 };
  await begin();
  await expect(lgtm('remove', '1')).rejects.toThrow('still open');
  await lgtm('abandon', '1', '--why', 'not needed');
  removeCopy = () => {
    throw new Error('It has unsaved work and was kept: a.ts');
  };
  await expect(lgtm('remove', '1')).rejects.toThrow('unsaved work');
  removeCopy = () => {};
  expect(await lgtm('remove', '1')).toContain('Its branch lgtm/task-1 is kept');
});

test('a change request reaches a chat that was closed at first, without another try from you', async () => {
  await untilCheck();
  await round();
  store.record(1, { kind: 'changes-requested', why: 'make it blue' });
  orca.closes(orca.pidIn('main-1')!);
  await round();
  expect(store.task(1)).toMatchObject({ state: { kind: 'running', given: false }, message: { problem: 'closed' }, fails: {} });
  expect(alert()).toBe('amber');
  orca.closes(orca.pidIn('new-terminal')!);
  orca.opens('new-terminal', 'chat of main-1');
  later(30_000);
  await round();
  expect(orca.wakes.at(-1)).toMatchObject({ terminal: 'new-terminal', subject: 'lgtm task 1: Do' });
  expect(store.task(1)).toMatchObject({ chat: { terminal: 'new-terminal' }, state: { kind: 'running', given: true } });
  expect(alert()).toBe('grey');
  expect(await from('new-terminal', 'history', '1')).toContain('make it blue');
});

test('lgtm runs the checks itself, and only then it is your turn', async () => {
  await untilCheck('1 | test | keeps the filter');
  await round();
  expect(store.task(1).state.kind).toBe('your-turn');
  expect(await lgtm('history', '1')).toContain('1. Keep the filter in the link: proven (keeps the filter)');
});

test('proof is out of date as soon as the code changes', async () => {
  await untilCheck('1 | test | keeps the filter');
  await round();
  version = 'v2';
  expect(await lgtm('history', '1')).toContain('proven, out of date');
});

test('without a pointer the decision stays a claim, whatever the worker says', async () => {
  await untilCheck();
  await round();
  expect(await lgtm('history', '1')).toContain('1. Keep the filter in the link: claim only');
});

test('a failed check sends the work back with the output, and the second one stops the task', async () => {
  check = async (_task, run) => seen(run, [], false);
  await untilCheck();
  await round();
  expect(store.task(1).step).toBe('do');
  await round();
  expect(await lgtm('history', '1')).toContain('expected 1, got 2');
  await lgtm('done', '1', '--run', '4', '--why', 'fixed', '--not-done', 'nothing');
  await round();
  expect(store.task(1).state).toMatchObject({ kind: 'needs-you', why: 'Failed: Tests' });
});

const misnamed = async (task: Task, run: number) => seen(run, task.shows.map((shows) => ({ ...shows, result: 'missing', misnamed: true, note: 'No test with this name ran. The closest names are "keeps the filter"', pictures: [] })));

test('a wrong test name goes back to the worker once, with the closest names, and is no failed try', async () => {
  check = misnamed;
  await untilCheck('1 | test | keep filter');
  await round();
  expect(store.task(1)).toMatchObject({ step: 'do', fails: {} });
  await round();
  expect(await lgtm('history', '1')).toMatch(/Sent back because: Check went back to Do, because a named test did not run\s+keep filter: No test with this name ran. The closest names are "keeps the filter"/);

  await lgtm('done', '1', '--run', '4', '--why', 'ok', '--not-done', 'nothing', '--shows', '1 | test | keep filter');
  await round();
  expect(store.task(1)).toMatchObject({ step: 'you', state: { kind: 'your-turn' } });
  expect(await lgtm('history', '1')).toContain('1. Keep the filter in the link: claim only');

  store.record(1, { kind: 'changes-requested', why: 'more' });
  await round();
  await lgtm('done', '1', '--run', '6', '--why', 'ok', '--not-done', 'nothing', '--shows', '1 | test | other');
  await round();
  expect(store.task(1).step).toBe('do');
});

test('a wrong test name in a check after your yes costs no second yes', async () => {
  const { version, team } = readTeamFiles(home).find(({ id }) => id === 'build')!;
  const [, work, checked, yours] = team!.steps;
  saveTeam(home, 'build', version, { ...team!, steps: [work!, yours!, checked!] });
  check = misnamed;
  await lgtm('start', 'Filter the list', '--decision', 'Keep the filter');
  await round();
  store.record(1, { kind: 'shows-set', shows: [{ decision: 'd1', kind: 'test', what: 'x' }] });
  await lgtm('done', '1', '--run', '1', '--why', 'ok', '--not-done', 'nothing');
  store.record(1, { kind: 'approved', parts: [] });
  await round();
  expect(store.task(1).state.kind).toBe('done');
});

test.each([['9 | test | x', "can't be read"], ['1 | page | /', 'does not say what changed'], ['1 | design | Before | a.png | It was small', 'not a version to choose']])('refuses "%s" and saves nothing', async (line, problem) => {
  await expect(untilCheck('1 | test | fits', line)).rejects.toThrow(`Nothing was saved. "`);
  await expect(lgtm('done', '1', '--run', '2', '--why', 'ok', '--shows', line)).rejects.toThrow(problem);
  expect(store.task(1)).toMatchObject({ step: 'do', state: { kind: 'running' }, shows: [] });
});

test('work that failed is saved without a sentence for its picture', async () => {
  await untilCheck('1 | page | /').catch(() => {});
  await lgtm('done', '1', '--run', '2', '--why', 'the site does not start', '--failed', '--shows', '1 | page | /');
  expect(store.history(1).findLast(({ went }) => went)).toMatchObject({ went: 'badly', why: 'the site does not start' });
});

test('an agent is asked once for the sentence of its picture, and then its work goes on without it', async () => {
  await lgtm('start', 'Compare libraries', '--team', 'research', '--decision', 'Name the smallest');
  await round();
  orca.says('LGTM: passed - three questions');
  await round();
  await round();
  const answer = 'LGTM: passed - done\nSHOWS: 1 | page | /';
  orca.says(answer);
  await round();
  expect(orca.newest().told[1]).toContain('does not say what changed');
  expect(store.task(1).step).toBe('do');
  orca.says(answer);
  await round();
  expect(store.task(1)).toMatchObject({ step: 'check', shows: [{ kind: 'page', what: '/' }] });
});

test('abandoning a task stops its checks', async () => {
  let stopped = false;
  check = (_task, _run, signal) =>
    new Promise((_, reject) => signal.addEventListener('abort', () => {
      stopped = true;
      reject(new Error('stopped'));
    }));
  await untilCheck();
  const working = round();
  await vi.waitFor(() => expect(store.task(1).state.kind).toBe('running'));
  await lgtm('abandon', '1', '--why', 'not needed');
  await working;
  expect(stopped).toBe(true);
  expect(store.task(1).state.kind).toBe('abandoned');
});

test('checks of two tasks run one after the other', async () => {
  let now = 0;
  let most = 0;
  check = async (_task, run) => {
    most = Math.max(most, ++now);
    await new Promise((resolve) => setTimeout(resolve, 10));
    now--;
    return seen(run);
  };
  for (const title of ['One', 'Two']) await lgtm('start', title, '--quick');
  await round();
  for (const id of ['1', '2']) await lgtm('done', id, '--run', '1', '--why', 'ok', '--not-done', 'nothing');
  await round();
  expect(most).toBe(1);
  expect(store.openTasks().map(({ state }) => state.kind)).toEqual(['your-turn', 'your-turn']);
});

test('a task that waits behind the checks of another says so', async () => {
  let finish = () => {};
  check = (_task, run) => new Promise((resolve) => (finish = () => resolve(seen(run))));
  for (const title of ['One', 'Two']) await lgtm('start', title, '--quick');
  await round();
  for (const id of ['1', '2']) await lgtm('done', id, '--run', '1', '--why', 'ok', '--not-done', 'nothing');
  expect(await lgtm('history', '2')).toContain('Now: Check starts next');
  const working = round();
  await vi.waitFor(() => expect(store.task(1).state.kind).toBe('running'));
  expect(await lgtm('history', '2')).toContain('Now: Check waits for the checks of task 1\n');
  expect(await lgtm('history', '1')).toContain('Now: Check is being done by lgtm');
  finish();
  await vi.waitFor(() => expect(store.task(2).state.kind).toBe('running'));
  finish();
  await working;
  expect(store.openTasks().map(({ state }) => state.kind)).toEqual(['your-turn', 'your-turn']);
});

test('checks that were cut off do not hold up the next task for ever', async () => {
  for (const title of ['One', 'Two']) await lgtm('start', title, '--quick');
  await round();
  for (const id of ['2', '1']) await lgtm('done', id, '--run', '1', '--why', 'ok', '--not-done', 'nothing');
  store.record(2, { kind: 'started' });
  store.close();
  connect();
  await round();
  await round();
  expect(store.openTasks().map(({ state }) => state.kind)).toEqual(['your-turn', 'your-turn']);
});

test('a new server runs checks again that were cut off', async () => {
  check = () => new Promise(() => {});
  await untilCheck();
  void round();
  await vi.waitFor(() => expect(store.task(1).state.kind).toBe('running'));
  store.close();
  check = async (_task, run) => seen(run);
  connect();
  await round();
  expect(store.task(1).state.kind).toBe('your-turn');
});

test('says when an agent that should only read changed files', async () => {
  await begin();
  await round();
  version = 'v2';
  orca.says(PLAN);
  await round();
  expect(await lgtm('history', '1', '--all')).toContain('Files in the folder changed while tech-lead worked');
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
    later(RETRY_AFTER_MS);
  }
  expect(store.task(1).state).toEqual({ kind: 'needs-you', why: 'tech-lead stopped before it was finished', unjudged: true });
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

test('an agent without a result is asked once more, and then its step is done again', async () => {
  await begin();
  await round();
  orca.says('I had a look.');
  await round();
  expect(orca.newest().told[1]).toContain('no LGTM line');
  orca.says('Still looking.');
  await round();
  expect(store.history(1).at(-1)).toMatchObject({ kind: 'broke', why: 'tech-lead gave no result', proof: ['Still looking.'] });
  expect(store.task(1)).toMatchObject({ step: 'plan', state: { kind: 'paused' }, fails: {} });
});

test('an agent whose conversation is full again at once is not asked, and the history names the way out', async () => {
  await begin();
  await round();
  orca.says('Autocompact is thrashing: the context refilled to the limit');
  await round();
  expect(orca.newest().told).toHaveLength(1);
  expect(store.history(1).at(-1)).toMatchObject({ kind: 'broke', why: 'tech-lead: Claude stopped it, because its conversation was full again right after it compacted. A larger size under Settings can help' });
  expect(store.task(1)).toMatchObject({ state: { kind: 'paused' }, fails: {} });
});

test('an agent that ends its turn without a word is asked, and does not keep its step for ever', async () => {
  vi.useFakeTimers({ now: new Date(2026, 11, 26, 2, 0), toFake: ['Date'] });
  await begin();
  await round();
  orca.becomes('idle');
  const minutes = async (count: number) => {
    for (let i = 0; i < count; i++) {
      vi.setSystemTime(Date.now() + 60_000);
      await round();
    }
  };
  await round();
  await minutes(4);
  expect(orca.newest().told).toHaveLength(1);
  await minutes(1);
  expect(orca.newest().told[1]).toContain('no LGTM line');
  orca.becomes('idle');
  await round();
  await minutes(4);
  expect(store.task(1).state.kind).toBe('running');
  await minutes(1);
  expect(store.history(1).at(-1)).toMatchObject({ kind: 'broke', why: 'tech-lead gave no result' });
});

test('an agent that waits for a permission, and a question, are shown in amber', async () => {
  await begin();
  await round();
  orca.becomes('waiting');
  await round();
  expect(alertOf(store.task(1), 1e9, Date.now(), store.openTasks())).toBe('amber');
  expect(await lgtm('history', '1')).toContain('waits for you');
  orca.becomes('working');
  await round();
  expect(alertOf(store.task(1), 1e9, Date.now(), store.openTasks())).toBe('grey');
  await lgtm('ask', '1', 'Which colour?');
  expect(alertOf(store.task(1), 1e9, Date.now(), store.openTasks())).toBe('amber');
});

test('a folder that Claude does not trust stops the task at once, because only you can change that', async () => {
  orca.host.startAgent = async ({ folder }) => Promise.reject(new NotTrusted(folder));
  await begin();
  await round();
  expect(store.task(1)).toMatchObject({ fails: {}, state: { kind: 'needs-you', unjudged: true, why: expect.stringContaining("Claude doesn't trust the folder C:/shop yet") } });
  expect(store.history(1).at(-1)).toMatchObject({ kind: 'broke', what: 'Plan could not go on, so the task stopped' });
});

test('an agent that can not be asked once more gives its step a second try', async () => {
  await begin();
  await round();
  orca.host.tellAgent = async () => Promise.reject(new HostError('The agent is gone'));
  orca.says('I had a look.');
  await round();
  await round();
  expect(store.history(1).at(-1)).toMatchObject({ kind: 'broke', why: 'tech-lead gave no result' });
  expect(store.task(1).state.kind).toBe('paused');
});

// The agents of lgtm ran in terminals until the end of December 2026.
test.each([true, false])('an agent from before this version is gone, so its step is done again, given: %s', async (given) => {
  await begin();
  await round();
  store.close();
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  const task = JSON.parse(db.prepare('SELECT body FROM tasks WHERE id = 1').get()!.body as string);
  db.prepare('UPDATE tasks SET body = ? WHERE id = 1').run(JSON.stringify({ ...task, state: { ...task.state, given, agent: { terminal: 'term_1', pane: 'tab:leaf' } } }));
  db.close();
  connect();
  expect(await lgtm('history', '1')).toContain('Now: ');
  await round();
  expect(store.task(1)).toMatchObject({ step: 'plan', fails: {}, state: { kind: 'paused', why: 'tech-lead stopped before it was finished' } });
  later(RETRY_AFTER_MS);
  await round();
  expect(orca.agents()).toHaveLength(2);
  expect(store.task(1).state).toMatchObject({ kind: 'running', agent: { id: 'agent-2' } });
});

test('when Orca is not there the task says what it waits for, tries again after a pause, and then stops', async () => {
  await begin();
  orca.breaks('The orca command was not found');
  await round();
  await round();
  expect(await lgtm('history', '1')).toContain('Now: Plan waits for a second try in half a minute. The orca command was not found\n');
  later(RETRY_AFTER_MS);
  await round();
  expect(store.task(1).state).toEqual({ kind: 'needs-you', why: 'The orca command was not found', unjudged: true });
});

test('a program that fails is no failed try of the work', async () => {
  await untilCheck();
  check = async () => Promise.reject(new Error('The disk is full'));
  await round();
  expect(store.task(1)).toMatchObject({ step: 'check', state: { kind: 'paused' } });
  later(RETRY_AFTER_MS);
  check = async (_task, run) => seen(run, [], false);
  await round();
  await round();
  expect(store.task(1)).toMatchObject({ step: 'do', fails: { check: 1 } });
});

test('when the terminal of the code reviewer closes after your yes, only the review is done again', async () => {
  mergeBy = 'lgtm';
  await lgtm('start', 'Filter the list');
  await round();
  orca.says('LGTM: passed - ok');
  await round();
  await workAndApprove(1);
  const until = async (state: string) => {
    for (let i = 0; i < 2; i++) {
      await round();
      orca.becomes('gone');
      await round();
      later(RETRY_AFTER_MS);
    }
    expect(store.task(1)).toMatchObject({ step: 'review', state: { kind: state }, approvedCommit: 'c7' });
  };
  await until('needs-you');
  expect(await lgtm('retry', '1')).toContain('Trying again. Task 1: Code review starts next');
  await until('needs-you');
  await lgtm('retry', '1');
  await round();
  orca.says('LGTM: passed - ok');
  await round();
  await round();
  expect(store.task(1).state.kind).toBe('done');
  expect(went(1).filter((what) => /^(Do|You)/.test(what))).toEqual(['Do passed', 'You approved the result']);
});

test('code review before your check judges the work of Do, sends it back without you, and Quick has none', async () => {
  const { version: before, team } = readTeamFiles(home).find(({ id }) => id === 'build')!;
  const [plan, work, checks, yours, review] = team!.steps;
  saveTeam(home, 'build', before, { ...team, steps: [plan, work, checks, review, yours] });
  await begin();
  await round();
  orca.says('LGTM: passed - ok');
  await round();
  const done = async () => {
    await round();
    const { state } = store.task(1);
    await lgtm('done', '1', '--run', String(state.kind === 'running' && state.run), '--why', 'it filters', '--not-done', 'no dark mode');
    await round();
    await round();
    expect(orca.newest()).toMatchObject({ role: 'code-reviewer' });
  };
  await done();
  const told = orca.newest().told[0]!;
  expect(told).toContain('LGTM: failed - why');
  expect(told).not.toMatch(/NOT DONE:|FIX FIRST:|SHOWS:|already said yes/);

  orca.says('LGTM: failed - an empty list crashes');
  await round();
  expect(store.task(1)).toMatchObject({ step: 'do' });
  expect(await lgtm('history', '1')).toContain('an empty list crashes');

  await done();
  orca.says('LGTM: passed - nothing left');
  await round();
  await round();
  expect(store.task(1)).toMatchObject({ step: 'you', state: { kind: 'your-turn' } });
  expect(workStep(store.task(1).loop)?.id).toBe('do');
  expect(quick(team!).steps.map(({ id }) => id)).toEqual(['do', 'check', 'you']);
  expect(quick(readTeam(home, 'build')).steps.map(({ id }) => id)).toEqual(['do', 'check', 'you']);
});

test('another try with a wish goes back to Do, so a program that fails on the work itself is no dead end', async () => {
  await lgtm('start', 'Filter the list');
  await round();
  orca.says('LGTM: passed - ok');
  await round();
  await workAndApprove(1);
  for (let i = 0; i < 2; i++) {
    await round();
    orca.becomes('gone');
    await round();
    later(RETRY_AFTER_MS);
  }
  expect(await lgtm('retry', '1', '--why', 'Take the old version')).toContain('Task 1: Do starts next');
});

test('a task with its own copy starts when the copy is ready, and other tasks go on meanwhile', async () => {
  place = { kind: 'copy', folder: 'C:/shop.worktrees/task-1', branch: 'lgtm/task-1', address: 'task-1.localhost', firstPort: 4600 };
  let ready = () => {};
  makePlace = () => new Promise((resolve) => (ready = resolve));
  await begin();
  const copying = round();
  place = { kind: 'normal', folder: 'C:/shop' };
  limits.agentsAtOnce = 2;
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
  [['start', 'x', '--after', '9 | uses it'], 'no task 9'],
  [['start', 'x', '--after', 'one'], 'number of the task'],
  [['link', '1'], 'lgtm link 5 --after "3 | what it needs from task 3"'],
  [['unlink', '1'], 'lgtm unlink 5 --after 3'],
  [['link', '1', '--after', '9 | uses it'], 'no task 9'],
  [['link', '1', '--after', '1 | uses it'], "can't wait for itself. Nothing changed"],
  [['start', 'x', '--part', 'huge | y'], 'Write a part as'],
  [['start', 'x', '--decision', 'a', '--part', 'low, for all | y'], 'Write a part as'],
  [['start', 'x', '--decision', 'a', '--part', 'low, for 1 9 | y'], 'There is no decision 9'],
  [['start', 'x', '--part', 'low, after the first | y'], 'Write a part as'],
  [['start', 'x', '--part', 'low | y', '--part', 'low, after 2 | z'], 'Part 2 can only wait for an earlier part, and 2 is not one'],
])('lgtm %j explains the mistake', async (args, message) => {
  await begin();
  await round();
  await expect(lgtm(...args)).rejects.toThrow(message);
});

/** A quick task in a project where lgtm merges, up to your yes to the commit `c7`. */
async function approveQuick(id = 1, title = 'Filter the list') {
  mergeBy = 'lgtm';
  await lgtm('start', title, '--quick');
  await workAndApprove(id);
}
async function workAndApprove(id: number, commit = 'c7') {
  await round();
  await lgtm('done', String(id), '--run', String(store.task(id).runs), '--why', 'it works', '--not-done', 'nothing');
  await round();
  store.record(id, { kind: 'approved', parts: [], commit });
}
const went = (id: number) => store.history(id).flatMap(({ what, went }) => (went ? [what] : []));

test('after your yes lgtm tests the work with the newest main branch and merges exactly what it tested', async () => {
  const merged: string[] = [];
  merge = async (_, tested) => {
    merged.push(tested);
    return MERGED;
  };
  await approveQuick();
  expect(merged).toEqual([]);
  await round();
  expect(merged).toEqual(['c7 on main 1']);
  expect(store.task(1).state).toEqual({ kind: 'done' });
  expect(went(1)).toEqual(['Do passed', 'Check passed', 'You approved the result', 'Test together passed', 'Merge passed']);
  expect(store.history(1).at(-1)!.why).toBe('The work is in main on this computer. lgtm did not push it');
});

test('the history says that a result was kept from the Check step, so it never looks like a new run', async () => {
  testTogether = async (_task, commit, run) => {
    const evidence = seen(run);
    const browser = { ...evidence.checks[0]!, name: 'Browser', seconds: 90, kept: { at: new Date(2026, 11, 28, 14, 3).getTime() } };
    return { state: 'tested', into: 'main', commit, evidence: { ...evidence, checks: [...evidence.checks, browser] } };
  };
  await approveQuick();
  await round();
  const line = store.history(1).find(({ what }) => what === 'Test together passed')!;
  expect(line.why).toBe('All checks passed, together with the newest main. Not run again, because the files are the same as in the Check step: Browser');
  expect(line.proof).toEqual([
    'Tests passed in 1 s',
    'Browser was not run again, because the files are the same as in the Check step. Kept from 2026-12-28 14:03: it passed in 90 s',
  ]);
});

test('a project with "merge: hand" ends with your yes, and lgtm tests and merges nothing more', async () => {
  testTogether = async () => expect.fail('lgtm must not do this');
  merge = async () => expect.fail('lgtm must not do this');
  await lgtm('start', 'Filter the list', '--quick');
  await workAndApprove(1);
  await round();
  expect(store.task(1)).toMatchObject({ state: { kind: 'done' }, loop: { steps: [{ id: 'do' }, { id: 'check' }, { id: 'you' }] } });
  expect(await lgtm('history', '1')).toContain('Now: done. Merge lgtm/task-1 yourself');
});

test('work that fails together with main is not merged, goes back to Do and needs a new yes, and the second time it stops', async () => {
  merge = async () => expect.fail('lgtm must not merge this');
  testTogether = async (_task, commit, run) => ({ state: 'tested', into: 'main', commit, evidence: seen(run, [], false) });
  await approveQuick();
  await round();
  expect(store.task(1)).toMatchObject({ step: 'do', state: { kind: 'ready' } });
  await round();
  const work = await lgtm('history', '1');
  expect(work).toContain('It passed alone, and fails together with the newest main. Merge main into lgtm/task-1');
  expect(work).toContain('expected 1, got 2');

  testTogether = async () => ({ state: 'clash', into: 'main', files: ['src/list.ts'] });
  await workAndApprove(1, 'c8');
  await round();
  expect(store.task(1).state).toMatchObject({ kind: 'needs-you', why: expect.stringContaining('change the same lines in src/list.ts') });
});

test('when main got other commits after the test, lgtm tests again before it merges', async () => {
  let main = 1;
  const tested: number[] = [];
  testTogether = async (_task, _commit, run) => {
    tested.push(main);
    return { state: 'tested', into: 'main', commit: `on ${main}`, evidence: seen(run) };
  };
  merge = async (_, commit) => {
    if (tested.length === 1) main = 2;
    return { state: commit === `on ${main}` ? 'merged' : 'moved', into: 'main' };
  };
  await approveQuick();
  await round();
  expect(store.task(1).state.kind).toBe('ready');
  await round();
  expect(tested).toEqual([1, 2]);
  expect(store.task(1).state.kind).toBe('done');
});

test('unsaved work in the way stops the merge at once, and another try merges what was tested, without new checks', async () => {
  const tested: string[] = [];
  const merged: string[] = [];
  testTogether = async (_task, commit, run) => {
    tested.push(commit);
    return { state: 'tested', into: 'main', commit: `${commit} on main`, evidence: seen(run) };
  };
  merge = async () => ({ state: 'in the way', into: 'main', folder: 'C:/shop', files: ['src/list.ts', 'notes.md'] });
  await approveQuick();
  await round();
  expect(store.task(1)).toMatchObject({ step: 'lgtm:merge', state: { kind: 'needs-you', why: expect.stringContaining('C:/shop has unsaved work in src/list.ts, notes.md') } });

  merge = async (_, commit) => {
    merged.push(commit);
    return MERGED;
  };
  await lgtm('retry', '1');
  await round();
  expect(store.task(1).state.kind).toBe('done');
  expect([tested, merged]).toEqual([['c7'], ['c7 on main']]);
});

const alert = () => alertOf(store.task(1), 1e9, Date.now(), store.openTasks());
const reminders = () => orca.wakes.filter(({ subject }) => subject.endsWith('is not finished')).length;
/** Your terminal has a quick task at Do since a moment ago. */
async function atDo() {
  orca.lists({ state: 'working' });
  await lgtm('start', 'Filter the list', '--quick');
  await round();
  await round();
}
async function after(minutes: number) {
  later(minutes * 60_000);
  await round();
}

test('a terminal that stops before Do is finished gets one reminder, then the card turns amber, and a later "lgtm done" still counts', async () => {
  await atDo();
  orca.lists({ since: Date.now() });
  await after(4);
  expect(reminders()).toBe(0);
  await after(1);
  expect(orca.wakes.at(-1)).toMatchObject({ terminal: 'main-1', subject: 'lgtm task 1: Do is not finished' });
  await after(4);
  expect(alert()).toBe('grey');
  await after(1);
  expect(alert()).toBe('amber');
  expect(await lgtm('history', '1', '--all')).toContain('Your terminal stopped before Do was finished');
  await after(60);
  expect(reminders()).toBe(1);
  expect(store.task(1)).toMatchObject({ step: 'do', state: { kind: 'running', run: 1 }, fails: {} });

  expect(await lgtm('done', '1', '--run', '1', '--why', 'it works', '--not-done', 'nothing')).toContain('Saved. Task 1: Check');
  expect(alert()).toBe('grey');
});

test('the mark goes away when the terminal works again, and a second stop brings no second reminder, also after a restart', async () => {
  await atDo();
  orca.lists({ since: Date.now() });
  await after(5);
  await after(5);
  expect(alert()).toBe('amber');
  orca.lists({ state: 'working', since: Date.now() });
  await after(1);
  expect(alert()).toBe('grey');
  store.close();
  connect();
  orca.lists({ state: 'finished', since: Date.now() });
  await after(4);
  expect(alert()).toBe('grey');
  await after(1);
  expect(alert()).toBe('amber');
  expect(reminders()).toBe(1);
});

test('a closed terminal turns the card amber, also when it closed while lgtm was off', async () => {
  await atDo();
  store.close();
  connect();
  // Orca no longer tells which terminal it was, only which chat.
  orca.lists({ terminal: null, state: 'stopped' });
  orca.closes(orca.pidIn('main-1')!);
  await after(1);
  expect(alert()).toBe('grey');
  await after(5);
  expect(alert()).toBe('amber');
  expect(reminders()).toBe(0);
  expect(await lgtm('history', '1', '--all')).toContain('Your terminal was closed before Do was finished');
  orca.opens('later', 'chat of main-1');
  await after(1);
  expect(orca.wakes.at(-1)).toMatchObject({ terminal: 'later', subject: 'lgtm task 1: Do is not finished' });
});

test('a chat that goes on in a new terminal is watched there, and gets no reminder while it works', async () => {
  await atDo();
  orca.closes(orca.pidIn('main-1')!);
  orca.opens('later', 'chat of main-1');
  orca.lists({ since: 0 }, { id: 'pane-2', terminal: 'later', state: 'working' });
  for (let i = 0; i < 4; i++) await after(5);
  expect([reminders(), alert(), store.task(1).chat!.terminal]).toEqual([0, 'grey', 'later']);
});

test('a chat that is open twice is judged by the window of its task, and by the other one when that closed', async () => {
  await atDo();
  orca.lists();
  const other = orca.opens(null, 'chat of main-1');
  orca.idles(other);
  for (let i = 0; i < 4; i++) await after(5);
  expect([reminders(), alert()]).toEqual([0, 'grey']);
  orca.closes(orca.pidIn('main-1')!);
  await after(1);
  await after(5);
  expect(reminders()).toBe(1);
});

test('a chat that closed turns the card amber, also when Orca lists it nowhere any more', async () => {
  await atDo();
  orca.lists();
  await after(5);
  expect(alert()).toBe('grey');
  orca.closes(orca.pidIn('main-1')!);
  await after(1);
  await after(5);
  expect(alert()).toBe('amber');
  expect(await lgtm('history', '1', '--all')).toContain('Your terminal was closed before Do was finished');
});

test('a chat that is opened again within five minutes, and then stops, still gets its reminder', async () => {
  await atDo();
  orca.lists({ terminal: null, state: 'stopped' });
  orca.closes(orca.pidIn('main-1')!);
  await after(1);
  orca.opens('later', 'chat of main-1');
  orca.lists({ id: 'pane-2', terminal: 'later', since: Date.now() });
  await after(1);
  expect(reminders()).toBe(0);
  await after(1);
  await after(5);
  expect([reminders(), orca.wakes.at(-1)!.terminal]).toEqual([1, 'later']);
});

test('a reminder never takes the place of an answer that nobody read yet', async () => {
  await atDo();
  orca.lists({ since: Date.now() });
  await lgtm('ask', '1', 'Which colour?');
  orca.readsNothing();
  orca.idles(orca.pidIn('main-1')!);
  store.recordAndTell(1, { kind: 'decided', text: 'Blue' }, answerWords);
  await round();
  await after(1);
  await after(5);
  await after(5);
  expect(store.task(1).message).toMatchObject({ subject: 'lgtm task 1: your question is answered', problem: 'held' });
  expect([reminders(), alert()]).toEqual([0, 'amber']);
  // The reminder that was held back can still follow.
  await lgtm('history', '1');
  await round();
  orca.lists({ since: Date.now() });
  await after(1);
  await after(5);
  expect(reminders()).toBe(1);
});

test('an agent of a step never takes the task over, and neither does a chat that yours started inside itself', async () => {
  await begin();
  await round();
  // Even with the name of a terminal, because an agent can get the environment of one.
  orca.opens('agent-terminal', 'chat of agent-1');
  await from('agent-terminal', 'decide', '1', 'Blue');
  await expect(from('agent-terminal', 'here', '1')).rejects.toThrow('lgtm sees no Claude chat here');
  expect(store.task(1)).toMatchObject({ chat: { id: 'chat of main-1', terminal: 'main-1' } });

  const outer = orca.pidIn('main-1')!;
  const inner = orca.opensInside(outer, 'inner');
  orca.pidIn = () => inner;
  await lgtm('decide', '1', 'Dark blue');
  expect(store.task(1).chat).toEqual({ id: 'chat of main-1', pid: outer, terminal: 'main-1' });
});

test('another try that is not possible does not move the task', async () => {
  await begin();
  expect(await from('other', 'retry', '1')).toContain('Nothing changed.');
  expect(store.task(1).chat!.terminal).toBe('main-1');
});

test('a step counts as given only when the chat has read the message, or looked at the task after it', async () => {
  orca.readsNothing();
  orca.hooks(false);
  await lgtm('start', 'Filter the list', '--quick');
  const given = () => (store.task(1).state as { given: boolean }).given;
  await round();
  await lgtm('history', '1');
  // It was not told yet, so this can have been a helper of the chat.
  expect(given()).toBe(false);
  orca.hooks(true);
  await round();
  expect(given()).toBe(false);
  await from('other', 'history', '1');
  await lgtm('history', '1', '--line', '1');
  await lgtm('part', '1', '1').catch(() => {});
  expect(given()).toBe(false);
  await lgtm('history', '1');
  expect(given()).toBe(true);
  expect(store.task(1).message!.readAt).toBeDefined();
});

test('"lgtm here" in a second window of the chat moves the task there, also while the first one is open', async () => {
  await lgtm('start', 'Filter the list', '--quick');
  const second = orca.opens('second', 'chat of main-1');
  await from('second', 'here', '1');
  expect(store.task(1).chat).toEqual({ id: 'chat of main-1', pid: second, terminal: 'second' });
});

test('"lgtm here" gives the task to the chat that says it, and shows it the step', async () => {
  await lgtm('start', 'Filter the list', '--quick');
  orca.closes(orca.pidIn('main-1')!);
  await round();
  expect(alert()).toBe('amber');
  expect(await from('other', 'here', '1')).toMatch(/^lgtm tells this chat from now on\.[\s\S]*lgtm done 1 --run 1/);
  expect(store.task(1)).toMatchObject({ chat: { id: 'chat of other', terminal: 'other' }, state: { given: true } });
  expect(alert()).toBe('grey');
  await expect(from('no chat here', 'here', '1')).rejects.toThrow('lgtm sees no Claude chat here');
  expect(store.task(1).chat!.terminal).toBe('other');
});

test('a command from a terminal without a chat does its work, but lgtm keeps telling the chat', async () => {
  await lgtm('start', 'Filter the list', '--quick');
  expect(await from('plain', 'decide', '1', 'Blue')).toContain('Saved.');
  await round();
  expect(orca.wakes.map(({ terminal }) => terminal)).toEqual(['main-1']);
});

/** A chat in a terminal that Orca knows nothing about, with a quick task at Do. */
async function outsideAtDo(): Promise<number> {
  const pid = orca.opens(null, 'outside');
  const command = (...args: string[]) => fromChat(pid, ...args);
  await command('start', 'Filter the list', '--quick');
  await round();
  expect(orca.wakes).toEqual([{ terminal: null, subject: 'lgtm task 1: Do', body: 'Run: lgtm history 1' }]);
  expect(store.task(1)).toMatchObject({ chat: { id: 'outside', pid }, state: { given: true } });
  return pid;
}

test('a task from a chat outside Orca goes on by itself, also while Orca is not running', async () => {
  orca.breaks('Orca gave no answer');
  const pid = await outsideAtDo();
  await fromChat(pid, 'done', '1', '--run', '1', '--why', 'it works', '--not-done', 'nothing');
  await round();
  store.record(1, { kind: 'changes-requested', why: 'make it blue' });
  await round();
  expect(orca.wakes.map(({ subject }) => subject)).toEqual(['lgtm task 1: Do', 'lgtm task 1: Do']);
  expect(store.task(1).chat).toEqual({ id: 'outside', pid });
});

test('a chat outside Orca that stops before its step is done gets one reminder, then the card turns amber', async () => {
  const pid = await outsideAtDo();
  await after(20);
  expect([reminders(), alert()]).toEqual([0, 'grey']);
  orca.idles(pid);
  await after(1);
  await after(5);
  expect([reminders(), alert()]).toEqual([1, 'grey']);
  await after(5);
  expect([reminders(), alert()]).toEqual([1, 'amber']);
});

test.each([
  ['closes', (pid: number) => orca.closes(pid), 'Your terminal was closed before Do was finished'],
  ['gets another chat with "/clear"', (pid: number) => orca.clears(pid, 'fresh'), 'Your terminal stopped before Do was finished'],
])('a chat outside Orca that %s turns the card amber', async (_name, ends, why) => {
  ends(await outsideAtDo());
  await after(1);
  await after(5);
  await after(5);
  expect(alert()).toBe('amber');
  expect(await lgtm('history', '1', '--all')).toContain(why);
  expect(orca.wakes.filter(({ subject }) => subject !== 'lgtm task 1: Do')).toEqual([]);
});

test('only a chat of yours can start a task', async () => {
  const no = 'Start a task from a Claude chat of yours, so lgtm can wake it';
  await expect(from('plain', 'start', 'One')).rejects.toThrow(no);
  await begin();
  await round();
  const agent = orca.opens(null, 'chat of agent-1');
  await expect(fromChat(agent, 'start', 'Two')).rejects.toThrow(no);
  expect(store.openTasks()).toHaveLength(1);
});

test('the card says so when the terminal reached the usage limit', async () => {
  await atDo();
  orca.lists({ since: Date.now(), said: "You've hit your 5-hour limit · resets 6:50am (Asia/Bangkok)" });
  await after(5);
  await after(5);
  expect(await lgtm('history', '1', '--all')).toContain('Your terminal reached its usage limit before Do was finished');
});

test.each([
  ['works', { state: 'working' }],
  ['waits for you', { state: 'waiting' }],
  ['waits for its helpers', { helperIds: ['h1'] }],
  ['is in no list', { id: 'other', terminal: 'other' }],
] as const)('a terminal that %s is left alone', async (_name, chat) => {
  await atDo();
  orca.lists({ ...chat, ...('helperIds' in chat && { helperIds: ['h1'] }) } as Parameters<typeof orca.lists>[0]);
  for (let i = 0; i < 4; i++) await after(5);
  expect([reminders(), alert()]).toEqual([0, 'grey']);
});

test('while Orca does not answer nothing changes', async () => {
  await atDo();
  orca.breaks('Orca gave no answer');
  for (let i = 0; i < 4; i++) await after(5);
  expect([reminders(), alert()]).toEqual([0, 'grey']);
});

test('a terminal that waits for your answer is never reminded, and the time counts again from your answer', async () => {
  await atDo();
  orca.lists({ since: Date.now() });
  await lgtm('ask', '1', 'Which colour?');
  for (let i = 0; i < 4; i++) await after(5);
  expect(reminders()).toBe(0);
  expect(store.history(1).at(-1)!.what).toBe('Question for you: Which colour?');

  await lgtm('decide', '1', 'Blue');
  await after(1);
  await after(4);
  expect([reminders(), alert()]).toEqual([0, 'grey']);
  await after(1);
  expect(reminders()).toBe(1);
});

// This is how a task was saved before 26 December 2026. Don't change it when tasks get new fields.
const SAVED = {
  project: 'shop', team: 'Build', title: 'Old', decisions: [], parts: [], terminal: 'main-1', place: { kind: 'normal', folder: 'C:/shop' }, id: 1, runs: 1, fails: {}, shows: [], after: [], placeReady: true, base: 'c1',
  loop: { adviser: false, steps: [{ id: 'do', name: 'Do', who: 'main', hands_over: 'The change', tries: 2 }, { id: 'check', name: 'Check', who: 'lgtm', hands_over: 'Proof', tries: 2, if_fails: 'do' }, { id: 'you', name: 'You check', who: 'you', hands_over: 'Your yes', tries: 2, if_fails: 'do' }] },
};
async function load(more: object) {
  await lgtm('start', 'Old', '--quick');
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  db.prepare('UPDATE tasks SET body = ? WHERE id = 1').run(JSON.stringify({ ...SAVED, ...more }));
  db.close();
}

test('a task that was at work when lgtm got this version goes on, is watched, and can end', async () => {
  await load({ step: 'do', state: { kind: 'running', run: 1, given: true } });
  orca.lists({ since: 0 });
  await round();
  await after(5);
  // Nobody can say which chat it is, until that one says so.
  expect([reminders(), alert()]).toEqual([0, 'grey']);
  await lgtm('here', '1');
  await after(1);
  await after(5);
  await after(5);
  expect([reminders(), alert()]).toEqual([1, 'amber']);
  await lgtm('done', '1', '--run', '1', '--why', 'it works', '--not-done', 'nothing');
  await round();
  store.record(1, { kind: 'approved', parts: [] });
  expect(store.task(1).state.kind).toBe('done');
});

test('a task that was paused or stopped before this version goes on as it did then', async () => {
  await load({ step: 'check', state: { kind: 'paused', until: Date.now() + 60_000 } });
  expect(await lgtm('history', '1')).toContain('Check waits for the usage limit, until');
  await after(1);
  expect(store.task(1).state.kind).toBe('your-turn');
  await load({ step: 'check', state: { kind: 'needs-you', why: 'Failed: Tests' }, fails: { check: 2 } });
  expect(await lgtm('retry', '1')).toContain('Task 1: Do starts next');
});

test('Orca is asked once for all tasks', async () => {
  await atDo();
  await lgtm('start', 'Sort the list', '--quick');
  await round();
  let asked = 0;
  orca.host.sessions = async () => (asked++, []);
  await after(1);
  await round();
  expect(asked).toBe(1);
});

test('two approved tasks are tested and merged one after the other', async () => {
  const order: string[] = [];
  testTogether = async ({ id }, commit, run) => {
    order.push(`test ${id}`);
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { state: 'tested', into: 'main', commit, evidence: seen(run) };
  };
  merge = async ({ id }) => {
    order.push(`merge ${id}`);
    return MERGED;
  };
  await approveQuick(1, 'One');
  mergeBy = 'lgtm';
  await lgtm('start', 'Two', '--quick');
  await Promise.all([round(), (async () => { while (store.task(2).state.kind !== 'running') await new Promise((resolve) => setTimeout(resolve, 1)); })()]);
  order.length = 0;
  await lgtm('start', 'Three', '--quick');
  await round();
  for (const id of [2, 3]) await lgtm('done', String(id), '--run', '1', '--why', 'ok', '--not-done', 'nothing');
  await round();
  for (const id of [2, 3]) store.record(id, { kind: 'approved', parts: [], commit: 'c' });
  await round();
  expect(order).toEqual(['test 2', 'merge 2', 'test 3', 'merge 3']);
});

test('a program that fails while lgtm tests approved work costs you no second yes', async () => {
  testTogether = async () => {
    throw new Error('npm ci failed');
  };
  await approveQuick();
  await round();
  expect(store.task(1)).toMatchObject({ step: 'lgtm:together', state: { kind: 'paused' }, approvedCommit: 'c7' });
  later(RETRY_AFTER_MS);
  await round();
  expect(store.task(1).state).toMatchObject({ kind: 'needs-you', why: 'npm ci failed' });
  await lgtm('retry', '1');
  expect(store.task(1)).toMatchObject({ step: 'lgtm:together', state: { kind: 'ready' }, approvedCommit: 'c7' });
});

test('a new server goes on with a merge that was cut off', async () => {
  await approveQuick();
  store.record(1, { kind: 'started' });
  store.record(1, { kind: 'passed', run: 3, why: 'ok', proof: [], testedCommit: 'tested' });
  store.record(1, { kind: 'started' });
  store.close();
  connect();
  const merged: string[] = [];
  merge = async (_, commit) => {
    merged.push(commit);
    return MERGED;
  };
  await round();
  expect(merged).toEqual(['tested']);
  expect(store.task(1).state.kind).toBe('done');
});

test('"lgtm done" is refused while files of the task are in no commit, until they are committed or left out on purpose', async () => {
  mergeBy = 'lgtm';
  await lgtm('start', 'Filter the list', '--quick', '--decision', 'Keep the filter');
  await round();
  leftOut = ['src/new.ts'];
  const done = ['done', '1', '--run', '1', '--why', 'ok', '--not-done', 'nothing', '--shows', '1 | test | x'];
  const before = store.task(1);
  await expect(lgtm(...done)).rejects.toThrow('Nothing was saved. These files are in no commit on lgtm/task-1, so they would not be merged: src/new.ts. Commit what belongs to this task and run the command again, or add --leave to leave them out');
  expect(store.task(1)).toEqual(before);

  const said = await lgtm(...done, '--leave');
  expect(said).toContain('Saved. Task 1: Check');
  expect(said).toContain('Left out of the merge: src/new.ts');
  expect(await lgtm(...done)).toContain('Nothing changed.');
});

test('"lgtm done" does not look at commits when the step failed, or when you merge by hand', async () => {
  leftOut = ['src/new.ts'];
  await lgtm('start', 'By hand', '--quick');
  mergeBy = 'lgtm';
  await lgtm('start', 'Not possible', '--quick');
  await round();
  expect(await lgtm('done', '1', '--run', '1', '--why', 'ok', '--not-done', 'nothing')).toContain('Saved.');
  expect(await lgtm('done', '2', '--run', '1', '--why', 'no way', '--failed')).toContain('Saved.');
});

test('"lgtm done" without --not-done is refused, shows what to add, and changes nothing however often it is tried', async () => {
  await atDoWithParts();
  const done = ['done', '1', '--run', '2', '--why', 'it filters', '--shows', '1 | test | x'];
  const before = [store.task(1), store.history(1)];
  for (const terminal of ['main-1', 'main-1', 'other']) {
    const refusal = await from(terminal, ...done).catch((error: Error) => error.message);
    expect(refusal).toMatch(/^Nothing was saved\./);
    for (const line of ['--not-done nothing', '--not-done "what you left out, and why"', '--not-done "1 | why"']) expect(refusal).toContain(`\n${line}`);
    await expect(from(terminal, ...done, '--not-done', ' ')).rejects.toThrow('Nothing was saved.');
  }
  expect([store.task(1), store.history(1)]).toEqual(before);

  expect(await lgtm(...done, '--not-done', 'nothing')).toContain('Saved. Task 1: Check');
  expect(store.task(1).notDone).toEqual([]);
  expect(await lgtm(...done)).toContain('Nothing changed.');
});

test('the worker says what it left out, as a whole or for one part, and a new try replaces it', async () => {
  await atDoWithParts();
  await expect(lgtm('done', '1', '--run', '2', '--why', 'ok', '--not-done', '7 | no time')).rejects.toThrow("Nothing was saved. Task 1 has no part 7, so --not-done can't be about it");
  await lgtm('done', '1', '--run', '2', '--why', 'ok', '--not-done', '2 | the design is missing', '--not-done', 'No Thai text yet');
  expect(store.task(1).notDone).toEqual([{ part: 'p2', text: 'the design is missing' }, { text: 'No Thai text yet' }]);
  await round();
  expect(store.task(1)).toMatchObject({ step: 'you', notDone: [{ part: 'p2' }, {}] });
  store.record(1, { kind: 'changes-requested', why: 'finish it' });
  await round();
  await lgtm('done', '1', '--run', '4', '--why', 'ok', '--not-done', 'Nothing');
  expect(store.task(1).notDone).toEqual([]);
});

test('a step that did not work out needs no --not-done, because --why has the reason', async () => {
  await atDoWithParts();
  expect(await lgtm('done', '1', '--run', '2', '--why', 'no way', '--failed')).toContain('Saved.');
  expect(store.task(1)).not.toHaveProperty('notDone');
});

test.each([
  ['NOT DONE: 1 | the source is offline\n- **NOT DONE:** prices of 2025', [{ part: 'p1', text: 'the source is offline' }, { text: 'prices of 2025' }]],
  ['NOT DONE: 9 | the source is offline', [{ text: '9 | the source is offline' }]],
  ['NOT DONE: nothing', []],
  ['All fine', undefined],
])('an agent that does the work and writes "%s" is taken at its word', async (words, notDone) => {
  await lgtm('start', 'Compare', '--team', 'research', '--part', 'low | Prices');
  await round();
  orca.says('LGTM: passed - the questions\nNOT DONE: only the worker of the task is asked');
  await round();
  expect(store.task(1)).not.toHaveProperty('notDone');
  await round();
  expect(orca.newest().told[0]).toContain('NOT DONE: nothing');
  orca.says(`${words}\nLGTM: passed - three sources`);
  await round();
  expect(store.task(1).step).toBe('check');
  expect(store.task(1).notDone).toEqual(notDone);
});

test('an unknown command shows all commands', async () => {
  for (const args of [[], ['help'], ['constructor']]) expect(await lgtm(...args)).toContain('lgtm ports');
});

const FOUND = 'LGTM: passed - it filters\n\n- FIX FIRST: src/list.ts:9, an empty list shows an error, when nothing fits the filter\n**FIX FIRST:** src/link.ts:4 loses the filter, when you press Back\n\nThe name `rows` could be shorter.';
/** Works through the task until its code review said this. Your yes is in between. */
async function reviewSays(text: string) {
  mergeBy = 'lgtm';
  await lgtm('start', 'Filter the list');
  await round();
  orca.says('LGTM: passed - ok');
  await round();
  await workAndApprove(1);
  await round();
  orca.says(text);
  await round();
}

test('what a review would fix first stops the task before the merge, and you can send it back', async () => {
  const merged: string[] = [];
  merge = async (_task, tested) => (merged.push(tested), MERGED);
  await reviewSays(FOUND);
  expect(orca.newest().told[0]).toContain('FIX FIRST:');
  await round();
  const task = store.task(1);
  expect(task).toMatchObject({ step: 'review', approvedCommit: 'c7', state: { kind: 'remarks', list: ['src/list.ts:9, an empty list shows an error, when nothing fits the filter', 'src/link.ts:4 loses the filter, when you press Back'] } });
  expect(alertOf(task, 60_000, Date.now(), [task])).toBe('amber');
  expect(await lgtm('history', '1')).toContain('Now: Code review passed, but found something to fix first. The user chooses on the page');

  store.record(1, { kind: 'changes-requested', why: 'src/list.ts:9 shows an error' });
  await round();
  const told = await lgtm('history', '1');
  expect(told).toContain('The user wants this fixed, from Code review:\nsrc/list.ts:9 shows an error');
  expect(told).toContain('The whole message of Code review');
  expect(told).toContain('The name `rows` could be shorter.');
  expect(told).not.toContain('Sent back because');
  expect(merged).toEqual([]);

  await lgtm('done', '1', '--run', String(store.task(1).runs), '--why', 'fixed', '--not-done', 'nothing');
  await round();
  expect(store.task(1).state.kind).toBe('your-turn');
});

test('you can go on without fixing what a review found, and exactly what you approved is merged', async () => {
  await reviewSays(FOUND);
  store.record(1, { kind: 'went-on' });
  await round();
  await round();
  expect(store.task(1)).toMatchObject({ state: { kind: 'done' }, testedCommit: 'c7 on main 1' });
});

test('a part that a review names after your yes sets nothing, and the task ends with only what you approved', async () => {
  await reviewSays('PART: high | Payment\nLGTM: passed - ok');
  await round();
  await round();
  expect(store.task(1)).toMatchObject({ state: { kind: 'done' }, parts: [], testedCommit: 'c7 on main 1' });
  expect(went(1)).toContain('Merge passed');
  expect(store.history(1).find(({ what }) => what === 'Code review passed')!.proof).toEqual([expect.stringContaining('PART: high | Payment')]);
});

test.each(['LGTM: passed - ok\nThe name could be shorter.', 'LGTM: passed - ok\nFIX FIRST: nothing', 'LGTM: passed - ok\nFIX FIRST: None found.'])('a review that would fix nothing first stops nothing: %j', async (text) => {
  await reviewSays(text);
  expect(store.task(1).step).not.toBe('review');
});

test('only an agent after your yes is asked what to fix first, and before it such a line changes nothing', async () => {
  await lgtm('start', 'Filter the list');
  await round();
  expect(orca.newest().told[0]).not.toContain('FIX FIRST');
  orca.says('LGTM: passed - a plan\nFIX FIRST: the title');
  await round();
  expect(store.task(1)).toMatchObject({ step: 'do' });
});

test('a review whose words lgtm can not read is asked once more, and then stops the task instead of the merge', async () => {
  await reviewSays('LGTM: passed - ok\nPlease FIX FIRST the empty list.');
  expect(orca.newest().told.at(-1)).toContain('lgtm could not read what you would fix first');
  expect(store.task(1)).toMatchObject({ step: 'review', state: { kind: 'running' } });
  orca.says('LGTM: passed - ok\nPlease FIX FIRST the empty list.');
  await round();
  expect(store.task(1).state).toMatchObject({ kind: 'remarks', list: [expect.stringContaining('could not read')] });
});

test('what you wanted fixed stays in the work after a failed check, and goes away with your next answer', async () => {
  await reviewSays(FOUND);
  store.record(1, { kind: 'changes-requested', why: 'the first thing\nthe second thing' });
  await round();
  await lgtm('done', '1', '--run', String(store.task(1).runs), '--why', 'fixed', '--not-done', 'nothing');
  check = async (_task, run) => seen(run, [], false);
  await round();
  await round();
  const told = await lgtm('history', '1');
  expect(told).toContain('Sent back because: Check failed');
  expect(told).toContain('The user wants this fixed, from Code review:\nthe first thing\nthe second thing');

  check = async (_task, run) => seen(run);
  await lgtm('done', '1', '--run', String(store.task(1).runs), '--why', 'fixed', '--not-done', 'nothing');
  await round();
  store.record(1, { kind: 'changes-requested', why: 'more room' });
  await round();
  const next = await lgtm('history', '1');
  expect(next).toContain('The user asked for changes:\nmore room');
  expect(next).not.toContain('The user wants this fixed');
});

test('changes you ask for after a yes to one part are your own words, and no review is named', async () => {
  await lgtm('start', 'Filter the list', '--part', 'low | One', '--part', 'low | Two');
  await round();
  orca.says('LGTM: passed - ok');
  await round();
  await round();
  await lgtm('done', '1', '--run', String(store.task(1).runs), '--why', 'it works', '--not-done', 'nothing');
  await round();
  store.record(1, { kind: 'approved', parts: ['p1'] });
  store.record(1, { kind: 'changes-requested', why: 'more room' });
  await round();
  const told = await lgtm('history', '1');
  expect(told).toContain('The user asked for changes:\nmore room');
  expect(told).not.toMatch(/The whole message of|wants this fixed/);
});

test('a step that passed and fails after another try is no wish of yours, and Do gets the new failure', async () => {
  merge = async () => ({ state: 'in the way', into: 'main', folder: 'C:/shop', files: ['notes.md'] });
  await reviewSays('LGTM: passed - ok');
  for (let i = 0; i < 3; i++) await round();
  expect(store.task(1)).toMatchObject({ step: 'lgtm:merge', state: { kind: 'needs-you' } });
  testTogether = async (_task, commit, run) => ({ state: 'tested', into: 'main', commit, evidence: seen(run, [], false) });
  await lgtm('retry', '1', '--why', 'Test it again');
  for (let i = 0; i < 3; i++) await round();
  const told = await lgtm('history', '1');
  expect(store.task(1).step).toBe('do');
  expect(told).toMatch(/Sent back because: Test together failed[\s\S]*expected 1, got 2/);
  expect(told).not.toContain('The user wants this fixed');
});

/** A quick task whose work waits at origin after your yes. */
async function atOrigin(then: Then = 'checks') {
  pullRequest = { then, how: 'merge' };
  merge = async (_task, _tested, _isWanted, tell) => {
    tell('pushing');
    tell('pushed');
    return { state: 'away', did: 'Pull request #1 is open on GitHub', says: 'Pull request #1 waits', asks: then === 'you', pullRequest: { number: 1, url: 'https://github.com/me/shop/pull/1' } };
  };
  mergeBy = 'pull-request';
  await lgtm('start', 'Filter the list', '--quick');
  await workAndApprove(1);
  await round();
  expect(store.task(1).state.kind).toBe('away');
}
/** The next look at origin, half a minute later. */
async function lookAgain() {
  later(30_000);
  await watchOrigin();
}

test('each merge strategy gives a new task its own last step, and "hand" gives none', async () => {
  const lastStep = async (strategy: Strategy) => {
    mergeBy = strategy;
    const { loop } = store.task(Number(/Task (\d+)/.exec(await lgtm('start', strategy, '--quick'))![1]));
    await lgtm('abandon', String(store.openTasks()[0]!.id), '--why', 'x');
    return [loop.steps.at(-1)!.name, loop.steps.at(-1)!.landing];
  };
  pullRequest = { then: 'checks', how: 'squash' };
  expect(await lastStep('lgtm')).toEqual(['Merge', { kind: 'here' }]);
  expect(await lastStep('push')).toEqual(['Merge and push', { kind: 'push' }]);
  expect(await lastStep('pull-request')).toEqual(['Pull request', { kind: 'pull-request', then: 'checks', how: 'squash' }]);
  expect(await lastStep('branch')).toEqual(['Push the branch', { kind: 'branch' }]);
  expect(await lastStep('hand')).toEqual(['You check', undefined]);
});

test('a task keeps the merge strategy it started with, also when Settings change', async () => {
  await atOrigin('you');
  mergeBy = 'lgtm';
  store.close();
  connect();
  expect(store.task(1)).toMatchObject({ state: { kind: 'away' }, pullRequest: { number: 1 }, loop: { steps: expect.arrayContaining([expect.objectContaining({ landing: { kind: 'pull-request', then: 'you', how: 'merge' } })]) } });
});

test('a pull request that you merge stays under Needs you until lgtm sees that it is merged', async () => {
  await atOrigin('you');
  look = async () => ({ state: 'waits', says: 'Pull request #1 waits until you merge it on GitHub', asks: true });
  await lookAgain();
  expect(alert()).toBe('amber');
  expect(await lgtm('history', '1')).toContain('Now: Pull request #1 waits until you merge it on GitHub: https://github.com/me/shop/pull/1');
  look = async () => ({ state: 'merged' });
  await watchOrigin();
  expect(store.task(1).state.kind, 'it looks only every 30 seconds').toBe('away');
  await lookAgain();
  expect(store.task(1)).toMatchObject({ state: { kind: 'done' }, pullRequest: { number: 1 } });
  expect(await lgtm('history', '1')).toContain('Now: done, and merged on GitHub: https://github.com/me/shop/pull/1');
  expect(left).toEqual([1]);
});

test('a pull request that somebody closes ends the task, and a task after it does not start', async () => {
  await atOrigin('you');
  await lgtm('start', 'Next', '--quick', '--after', '1 | uses it');
  look = async () => ({ state: 'closed' });
  await lookAgain();
  expect(store.task(1).state.kind, 'closing and opening it again starts the checks once more').toBe('away');
  await lookAgain();
  await round();
  expect(store.task(1).state).toMatchObject({ kind: 'abandoned', why: expect.stringContaining('closed the pull request') });
  expect(store.task(2).state.kind).toBe('ready');
});

test('lgtm merges only what was green in two looks, one after the other', async () => {
  await atOrigin();
  let merged = 0;
  mergeThere = async () => {
    merged++;
    return { state: 'merged' };
  };
  look = async () => ({ state: 'green' });
  await lookAgain();
  look = async () => ({ state: 'waits', says: 'waits for one check', asks: false });
  await lookAgain();
  look = async () => ({ state: 'green' });
  await lookAgain();
  expect(merged).toBe(0);
  await lookAgain();
  expect(merged).toBe(1);
  expect(store.task(1).state.kind).toBe('done');
});

test('a failed check on GitHub goes back to Do and needs a new yes, and the second one stops the task', async () => {
  await atOrigin();
  look = async () => ({ state: 'back', why: 'Tests failed on GitHub, in pull request #1' });
  await lookAgain();
  expect(store.task(1)).toMatchObject({ step: 'do', state: { kind: 'ready' } });
  await round();
  expect(await lgtm('history', '1')).toContain('Tests failed on GitHub, in pull request #1');
  await workAndApprove(1, 'c8');
  await round();
  expect(store.task(1)).toMatchObject({ approvedCommit: 'c8', state: { kind: 'away' } });
  await lookAgain();
  expect(store.task(1)).toMatchObject({ step: 'lgtm:merge', state: { kind: 'needs-you' } });
  await lgtm('retry', '1', '--why', 'Skip that test on GitHub');
  expect(store.task(1).step).toBe('do');
});

test('when main at origin moves, the same work is tested again without a new yes, and that is no failed try', async () => {
  await atOrigin();
  look = async () => ({ state: 'green' });
  mergeThere = async () => ({ state: 'moved', into: 'origin/main' });
  for (let i = 0; i < 4; i++) {
    await lookAgain();
    await lookAgain();
    expect(store.task(1)).toMatchObject({ step: 'lgtm:together', state: { kind: 'ready' }, approvedCommit: 'c7', fails: {} });
    await round();
    expect(store.task(1).state.kind).toBe('away');
  }
});

test('work at origin goes back to Do with your words, and never without any', async () => {
  await atOrigin('you');
  await expect(lgtm('retry', '1')).rejects.toThrow('say what should be different');
  expect(await lgtm('retry', '1', '--why', 'Use the short name')).toContain('Sent back.');
  await round();
  // Others can have added commits to the branch there.
  expect(await lgtm('history', '1')).toContain('If origin/lgtm/task-1 exists, merge it into lgtm/task-1.');
  expect(await lgtm('history', '1')).toContain('Use the short name');
});

test('an answer from origin about work that you sent back meanwhile counts for nothing, and nothing is merged', async () => {
  await atOrigin();
  let merges = 0;
  mergeThere = async () => {
    merges++;
    return { state: 'merged' };
  };
  look = async () => {
    await lgtm('retry', '1', '--why', 'Use the short name');
    return { state: 'merged' };
  };
  await lookAgain();
  expect(store.task(1)).toMatchObject({ step: 'do', state: { kind: 'ready' } });
  expect(merges).toBe(0);
});

test('a network that is gone asks you only after about five minutes, and goes on by itself later', async () => {
  await atOrigin();
  look = async () => {
    throw new Error('origin did not answer: no network');
  };
  for (let i = 0; i < 9; i++) await lookAgain();
  expect(alert()).toBe('grey');
  await lookAgain();
  expect(alert()).toBe('amber');
  look = async () => ({ state: 'waits', says: 'waits for one check', asks: false });
  await lookAgain();
  expect(alert()).toBe('grey');
});

test('something that only you can solve stops the task at once, before and after the test', async () => {
  testTogether = async () => {
    throw new NeedsYou('gh is not signed in to GitHub');
  };
  mergeBy = 'pull-request';
  await lgtm('start', 'Filter the list', '--quick');
  await workAndApprove(1);
  await round();
  expect(store.task(1)).toMatchObject({ step: 'lgtm:together', state: { kind: 'needs-you', why: 'gh is not signed in to GitHub' } });
});

test('work that waits at origin leaves its place to other tasks', async () => {
  await atOrigin('you');
  for (const title of ['Two', 'Three', 'Four']) await lgtm('start', title, '--quick');
  expect(await lgtm('start', 'Five', '--quick')).toContain('already has 3 open tasks: 2, 3, 4');
});

const COPY: Place = { kind: 'copy', folder: 'C:/shop.worktrees/task-5', branch: 'lgtm/task-5', address: 'task-5.localhost', firstPort: 4600 };
const fillShop = async () => {
  for (const title of ['One', 'Two', 'Three']) await lgtm('start', title, '--quick');
};

test('a full project queues a task and says so, and lgtm starts it by itself when a task ends', async () => {
  await fillShop();
  const said = await lgtm('start', 'Four', '--quick', '--decision', 'Keep it small');
  expect(said).toContain('Task 4 did not start yet. It is in the queue, place 1. It starts by itself when there is room.');
  expect(said).toContain('shop already has 3 open tasks: 1, 2, 3.');
  expect(await lgtm('start', 'Five', '--quick', '--after', '1 | uses it')).toContain('Task 5 did not start yet. It is in the queue, place 2. It waits for task 1.');
  expect(await lgtm('start', 'Four')).toContain('Nothing changed. Task 4 has this title already: in the queue, place 1');
  await round();
  expect(store.task(4).state.kind).toBe('queued');

  place = COPY;
  makePlace = async () => {
    throw new Error('the disk is full');
  };
  await lgtm('abandon', '2', '--why', 'not needed');
  await round();
  expect(store.task(4)).toMatchObject({ state: { kind: 'ready' }, place: COPY, placeReady: false });
  // As if lgtm had stopped right after it let the task in.
  store.close();
  makePlace = async () => {};
  connect();
  await round();
  await round();
  expect(store.task(4)).toMatchObject({ step: 'do', placeReady: true, state: { kind: 'running' }, decisions: [{ text: 'Keep it small' }] });
  expect(store.task(5).state.kind).toBe('queued');
});

test('the commands of a task in the queue make sense, and those of a step say why not', async () => {
  await fillShop();
  await lgtm('start', 'Four', '--part', 'low | text');
  expect(await lgtm('decide', '4', 'Keep it small')).toBe('Saved. Task 4: in the queue, place 1. It starts by itself when there is room.');
  expect(await lgtm('link', '4', '--after', '2 | uses it')).toContain('in the queue, place 1. It waits for task 2.');
  expect(await lgtm('history', '4')).toContain('Now: in the queue, place 1. It waits for task 2');
  expect(await lgtm('retry', '4')).toContain('Nothing changed. Task 4: in the queue');
  expect(await lgtm('ports')).toContain('4  Four\n   in the queue, so it has no address or folder yet');
  const why = 'Task 4 is in the queue, so none of its steps has started. lgtm starts it by itself when there is room';
  await expect(lgtm('part', '4', '1')).rejects.toThrow(why);
  await expect(lgtm('done', '4', '--run', '1', '--why', 'x', '--not-done', 'nothing')).rejects.toThrow(why);
  await expect(lgtm('advice', '4')).rejects.toThrow(why);
  expect(await lgtm('abandon', '2', '--why', 'not needed')).toContain('Abandoned. Its branch and folder are kept.');
  expect(await lgtm('history', '4')).toContain('It waits for task 2, which was abandoned. Run lgtm unlink 4 --after 2');
  expect(await lgtm('abandon', '4', '--why', 'too late')).toBe('Removed from the queue. Task 4: abandoned: too late.');
  expect(await lgtm('remove', '4')).toBe('Task 4 never left the queue, so it has no folder to remove.');
  // It taught nothing, because nobody worked on it.
  expect(store.lessons.waiting().map(({ id }) => id)).toEqual([2]);
});

test('a project that gets room for two lets two in, and a task that started is not removed from the queue', async () => {
  await fillShop();
  for (const title of ['Four', 'Five', 'Six']) await lgtm('start', title, '--quick');
  queue.sort('shop', [6, 4]);
  await lgtm('abandon', '1', '--why', 'not needed');
  await lgtm('abandon', '2', '--why', 'not needed');
  await Promise.all([queue.letIn(), queue.letIn()]);
  expect(store.openTasks().map(({ id, state }) => [id, state.kind])).toEqual([[3, 'ready'], [4, 'ready'], [5, 'queued'], [6, 'ready']]);
  expect(() => queue.remove(6)).toThrow('Task 6 left the queue already, so nothing changed');
  queue.remove(5);
  expect(store.task(5).state).toEqual({ kind: 'abandoned', why: 'Removed from the queue' });
});

test('one project that lgtm can not read does not stop the queues of the others', async () => {
  const said = vi.spyOn(console, 'error').mockImplementation(() => {});
  await lgtm('start', 'One', '--quick');
  const { id: _, after: __, ...one } = store.task(1);
  for (const project of ['gone', 'shop']) for (let i = 0; i < 4; i++) store.create({ ...one, chat: one.chat!, project });
  const openTasksPerProject = (project: string) => {
    if (project === 'gone') throw new Error('There is no project "gone" any more');
    return 3;
  };
  store.record(1, { kind: 'abandoned', why: '' });
  await createQueue({ store, limits: { ...limits, openTasksPerProject }, folderOf: () => 'C:/shop', choosePlace: async () => place, oneAtATime: (work) => work() }).letIn();
  expect(said).toHaveBeenCalledExactlyOnceWith('The queue of gone: There is no project "gone" any more');
  expect(store.openTasks().filter(({ state }) => state.kind === 'queued').map(({ id }) => id)).toEqual([5, 9]);
  said.mockRestore();
});

test('a new server goes on looking at work that waits at origin', async () => {
  await atOrigin('you');
  store.close();
  connect();
  await watchOrigin();
  expect(store.task(1).state.kind).toBe('done');
});

test('a pushed merge says where the work is, also when main on this computer could not follow', async () => {
  mergeBy = 'push';
  merge = async () => ({ state: 'merged', into: 'main', kept: 'C:/shop has unsaved work in a.ts' });
  await lgtm('start', 'Filter the list', '--quick');
  await workAndApprove(1);
  await round();
  expect(store.history(1).at(-1)!.why).toBe('The work is in main at origin. main on this computer stays as it was, because C:/shop has unsaved work in a.ts');
  expect(await lgtm('history', '1')).toContain('Now: done, merged and pushed to origin');
});

test('when you abandon a task while its work goes out, the page says what went out', async () => {
  mergeBy = 'push';
  let wanted: boolean | undefined;
  merge = async (_task, _tested, isWanted) => {
    const before = isWanted();
    await lgtm('abandon', '1', '--why', 'Wrong idea.');
    wanted = before && !isWanted();
    return { state: 'merged', into: 'main' };
  };
  await lgtm('start', 'Filter the list', '--quick');
  await workAndApprove(1);
  await round();
  expect(wanted).toBe(true);
  expect(store.task(1).state).toEqual({ kind: 'abandoned', why: 'Wrong idea. But the work went out just before that: The work is in main at origin. main on this computer has it too' });
  expect(store.history(1).at(-1)!.what).toBe('The work went out just before you abandoned the task');
});

test('a task that you abandon while its merge at origin goes on counts as in work until the page can say what went out', async () => {
  await atOrigin();
  look = async () => ({ state: 'green' });
  await lookAgain();
  const during: boolean[] = [];
  mergeThere = async () => {
    await lgtm('abandon', '1', '--why', 'Wrong idea.');
    await round();
    during.push(worksOn(1));
    return { state: 'merged' };
  };
  await lookAgain();
  expect([during, worksOn(1)]).toEqual([[true], false]);
  expect(store.history(1).at(-1)!.what).toBe('The work went out just before you abandoned the task');
});

test('commits of others at origin send the work back to Do', async () => {
  mergeBy = 'branch';
  testTogether = async () => {
    throw new NeedsWork('origin has other commits on lgtm/task-1');
  };
  await lgtm('start', 'Filter the list', '--quick');
  await workAndApprove(1);
  await round();
  expect(store.task(1)).toMatchObject({ step: 'do', state: { kind: 'ready' } });
  await round();
  expect(await lgtm('history', '1')).toContain('origin has other commits on lgtm/task-1');
});

test('nothing says that work was pushed or that a pull request is open when there was nothing to merge', async () => {
  testTogether = async () => ({ state: 'nothing', into: 'main' });
  for (const [i, strategy] of (['push', 'pull-request', 'branch'] as const).entries()) {
    mergeBy = strategy;
    await lgtm('start', strategy, '--quick');
    await workAndApprove(i + 1);
    await round();
    expect(await lgtm('history', String(i + 1))).toContain('Now: done. There was nothing left to merge');
  }
});

test('when you send work back while GitHub merges it, the history says that it went in', async () => {
  await atOrigin();
  look = async () => ({ state: 'green' });
  mergeThere = async () => {
    await lgtm('retry', '1', '--why', 'Use the short name');
    await round();
    return { state: 'merged' };
  };
  await lookAgain();
  await lookAgain();
  expect(left, 'the worker is in that folder now').toEqual([]);
  expect(store.task(1)).toMatchObject({ step: 'do', state: { kind: 'running' } });
  expect(await lgtm('history', '1')).toContain('The work went out just before you sent it back. The work is in main at origin');
});

test('main can move after every test, and the work is tested again each time without a new yes', async () => {
  mergeBy = 'push';
  let moves = 0;
  merge = async () => (moves++ < 4 ? { state: 'moved', into: 'main' } : { state: 'merged', into: 'main' });
  await lgtm('start', 'Filter the list', '--quick');
  await workAndApprove(1);
  for (let i = 0; i < 6; i++) await round();
  expect(store.task(1)).toMatchObject({ state: { kind: 'done' }, approvedCommit: 'c7', fails: {} });
  expect(moves).toBe(5);
});

const LOW_PLAN = 'PART: low | Filter button\nMODEL: review | haiku\nLGTM: passed - ok';
const HIGH_PLAN = 'PART: high | Payment\nMODEL: review | haiku\nLGTM: passed - ok';
const choose = (model: string | null, step = 'review') => store.record(1, { kind: 'model-chosen', step, model });
/** The planner answers, and the work goes on to your check. */
async function toYou(plan: string) {
  await round();
  orca.says(plan);
  await round();
  await round();
  await lgtm('done', '1', '--run', String(store.task(1).runs), '--why', 'ok', '--not-done', 'nothing');
  await round();
}
/** Brings the task to its code review, and gives back the agent that does it. */
async function toReview(plan = LOW_PLAN) {
  await toYou(plan);
  store.record(1, { kind: 'approved', parts: store.task(1).parts.map(({ id }) => id) });
  await round();
  return orca.newest();
}

test('the planner reads the steps and the models, and its choice starts the later step', async () => {
  await begin();
  const reviewer = await toReview();
  expect(orca.agents()[0]!.told[0]).toContain('MODEL: review | opus');
  expect(orca.agents()[0]).not.toHaveProperty('model');
  expect(reviewer).toMatchObject({ role: 'code-reviewer', model: 'haiku' });
  expect(reviewer.told[0]).not.toContain('You can choose a model');
  expect(store.history(1).map(({ what }) => what)).toContain('The plan chose haiku for Code review');
  expect(await lgtm('history', '1')).toContain("Code review is being done by code-reviewer (haiku, the planner's choice)");
});

test('a cheap model that the planner chose does not review a high-risk part, and the history says why', async () => {
  inFiles = { 'code-reviewer': 'opus' };
  await begin();
  expect(await toReview(HIGH_PLAN)).not.toHaveProperty('model');
  expect(store.history(1).at(-1)).toMatchObject({
    what: 'Code review started, done by code-reviewer', model: { by: 'file', name: 'opus' },
    why: 'The planner chose haiku, but the part "Payment" is high risk. For such work lgtm takes only opus from the planner',
  });
});

test.each([
  ['high, database', 'haiku', undefined, 'The planner chose haiku, but in its plan the part "Saved filters" changes the database. For such work lgtm takes only opus from the planner'],
  ['high, database', 'opus', 'opus', ''],
  ['low', 'haiku', 'haiku', ''],
])('in a second plan a part that is "%s" counts for its choice of %s, and the parts of the task stay as they are', async (risk, chosen, model, why) => {
  await begin();
  await toYou(LOW_PLAN);
  const { parts } = store.task(1);
  store.record(1, { kind: 'changes-requested', why: 'Save the filters too', to: 'plan' });
  await round();
  expect(orca.newest().told[0]).toMatch(/^PART: high, database \| /m);

  const reviewer = await toReview(`PART: ${risk} | Saved filters\nMODEL: review | ${chosen}\nLGTM: passed - ok`);
  expect(store.task(1).parts).toEqual(parts);
  expect([reviewer.role, reviewer.model, store.history(1).at(-1)!.why]).toEqual(['code-reviewer', model, why]);
});

test('a risky change that lgtm finds only later counts too, and so does Git that gives no answer', async () => {
  const files = [{ path: 'db/1.sql', added: 1, removed: 0, patch: '' }] as Found['files'];
  findRisky = async () => [{ id: 'f', name: 'Changes the database', risk: 'high', changesDatabase: true, files }];
  await begin();
  expect(await toReview()).not.toHaveProperty('model');
  expect(store.history(1).at(-1)!.why).toContain('but lgtm found "Changes the database" in the code');

  findRisky = () => Promise.reject(new Error('no git'));
  store.record(1, { kind: 'limit-hit', run: store.task(1).runs, until: 0 });
  await round();
  expect(orca.newest()).not.toHaveProperty('model');
  expect(store.history(1).at(-1)!.why).toContain('could not look');
});

test('your choice wins also for high-risk work, stays after a new plan, and a change while the step runs counts from the next try', async () => {
  await begin();
  choose('haiku');
  expect(await toReview(HIGH_PLAN.replace('haiku', 'opus'))).toMatchObject({ model: 'haiku' });
  choose('sonnet');
  orca.runsOn('claude-haiku-5-5');
  orca.says('LGTM: failed - no');
  await round();
  expect(store.history(1).findLast(({ what }) => what.startsWith('Code review failed'))!.model).toEqual({ by: 'you', name: 'haiku', ran: 'claude-haiku-5-5' });
  expect(store.task(1)).toMatchObject({ yourModels: { review: 'sonnet' } });
});

test('without a choice an agent gets no model, and the file of the agent is only named', async () => {
  inFiles = { 'tech-lead': 'opus' };
  const said = await begin();
  expect(said).toContain("Steps: Plan (opus, from the agent's file), Do, Check, You check, Code review (Claude's own default).");
  await round();
  expect(orca.newest()).not.toHaveProperty('model');
  expect(store.task(1).state).toMatchObject({ model: { by: 'file', name: 'opus' } });
});

test('the model of a step in the team starts it, and LGTM_MODEL stays on top of everything', async () => {
  const { version } = readTeamFiles(home).find(({ id }) => id === 'build')!;
  const team = readTeam(home, 'build');
  saveTeam(home, 'build', version, { ...team, steps: team.steps.map((step) => (step.id === 'plan' ? { ...step, model: 'sonnet' } : step)) });
  await begin();
  await round();
  expect(orca.newest()).toMatchObject({ role: 'tech-lead', model: 'sonnet' });
  orca.says('LGTM: failed - no');
  await round();

  store.close();
  forced = 'haiku';
  connect();
  store.record(1, { kind: 'model-chosen', step: 'plan', model: 'opus' });
  await round();
  expect(orca.newest()).toMatchObject({ role: 'tech-lead', model: 'haiku' });
});

test('an agent that is asked once more, or is gone, still says what it ran on', async () => {
  await begin();
  await round();
  orca.runsOn('claude-opus-5-6');
  orca.says('no result line');
  await round();
  expect(orca.newest().told).toHaveLength(2);
  orca.becomes('gone');
  await round();
  expect(store.history(1).at(-1)).toMatchObject({ kind: 'broke', model: { by: 'default', ran: 'claude-opus-5-6' } });
});

test('the risk of a third plan takes the place of the second', async () => {
  await begin();
  for (const risk of ['low', 'high']) {
    await toYou(LOW_PLAN.replace('low', risk));
    store.record(1, { kind: 'changes-requested', why: 'more', to: 'plan' });
  }
  expect(await toReview()).toMatchObject({ role: 'code-reviewer', model: 'haiku' });
});

test.each([
  ['', "there is no part, so lgtm can't tell the risk", ''],
  ['PART: low | Button\nPART: hgih | Pay\n', "lgtm can't read a PART line, so it can't tell the risk", '. Left out: lgtm can\'t read "PART: hgih | Pay"'],
  ['- **PART 1:** high, database | Pay\n', 'the part "Pay" changes the database', ''],
])('a third plan with the parts "%s" does not make the work safe', async (parts, risk, leftOut) => {
  await begin();
  for (const plan of [LOW_PLAN, 'PART: high, database | Saved filters\nMODEL: review | haiku\nLGTM: passed - ok']) {
    await toYou(plan);
    store.record(1, { kind: 'changes-requested', why: 'more', to: 'plan' });
  }
  const reviewer = await toReview(`${parts}MODEL: review | haiku\nLGTM: passed - ok`);
  expect(reviewer.role).toBe('code-reviewer');
  expect(reviewer).not.toHaveProperty('model');
  expect(store.history(1).at(-1)!.why).toBe(`The planner chose haiku, but in its plan ${risk}. For such work lgtm takes only opus from the planner`);
  expect(store.history(1).findLast(({ kind }) => kind === 'models-planned')).toMatchObject({ what: 'The plan chose haiku for Code review', why: `In this plan ${risk}${leftOut}` });
});

test('a plan whose risk nobody knows can still choose the strongest model, and you any', async () => {
  await begin();
  expect(await toReview('MODEL: review | opus\nLGTM: passed - ok')).toMatchObject({ role: 'code-reviewer', model: 'opus' });
  choose('haiku');
  store.record(1, { kind: 'limit-hit', run: store.task(1).runs, until: 0 });
  await round();
  expect(orca.newest()).toMatchObject({ role: 'code-reviewer', model: 'haiku' });
});

test('the history names the PART lines that lgtm could not use, also when no other part is there', async () => {
  const setIn = (id: number) => store.history(id).find(({ kind }) => kind === 'parts-set');
  await begin();
  await round();
  orca.says('PART: low, for all | Button\nPART: hgih | Pay\nLGTM: passed - ok');
  await round();
  expect(setIn(1)).toMatchObject({ what: 'Parts set: Button (low)', why: 'Left out: lgtm can\'t read "PART: hgih | Pay". The numbers in "PART: low, for all | Button" are not clear' });
  await lgtm('abandon', '1', '--why', 'no');
  await begin();
  await round();
  orca.says('PART: hgih | Pay\nLGTM: passed - ok');
  await round();
  expect(setIn(2)).toMatchObject({ what: 'Parts set: none', why: 'Left out: lgtm can\'t read "PART: hgih | Pay"' });
});

test('a model that the planner made up, or a step that is not there, never fails the plan', async () => {
  await begin();
  await round();
  orca.says('PART: high, opus, for 1 | Payment\nMODEL: review | gpt-6\nMODEL: tests | opus\nLGTM: passed - ok');
  await round();
  expect(store.task(1)).toMatchObject({ step: 'do', parts: [{ decisions: ['d1'] }] });
  expect(store.task(1)).not.toHaveProperty('plannedModels');
  expect(store.history(1).at(-2)).toMatchObject({ what: 'The plan chose no model', why: 'Left out: "gpt-6" for Code review is not on the list in Settings. There is no step "tests"' });
});

/** What Claude writes into the transcript of a chat for one message. Output counts five times. */
function writes(chat: string, message: string, output: number, at = Date.now()): void {
  mkdirSync(join(home, 'projects', 'shop'), { recursive: true });
  const usage = { input_tokens: 0, output_tokens: output, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  appendFileSync(join(home, 'projects', 'shop', `${chat}.jsonl`), `${JSON.stringify({ type: 'assistant', timestamp: new Date(at).toISOString(), message: { id: message, model: 'claude-opus-5-6', usage } })}\n`);
}
const MILLION = 1_000_000;
/** Plan ran and used this many weighted tokens, and Do is next. */
async function planned(weighted: number) {
  await begin();
  await round();
  writes('chat of agent-1', 'm1', weighted / 5);
  orca.says(PLAN);
  await round();
  expect(store.task(1)).toMatchObject({ step: 'do', state: { kind: 'ready' } });
}

test('a task over the limit in Settings needs you before its next step, and nobody is asked to work', async () => {
  tokenLimit = 15 * MILLION;
  await planned(16.2 * MILLION);
  await round();
  expect(store.task(1).state).toMatchObject({ kind: 'needs-you', over: { used: 16.2 * MILLION, limit: 15 * MILLION } });
  expect(store.task(1).message).toBeUndefined();
  expect(orca.wakes).toEqual([]);
  expect(await lgtm('history', '1')).toContain('The task used 16.2 million weighted tokens, and its limit is 15 million');
});

test('a step that runs is never cut off, however much it uses', async () => {
  tokenLimit = 1;
  await begin();
  await round();
  writes('chat of agent-1', 'm1', MILLION);
  await tokens.round();
  await round();
  expect(store.task(1).state.kind).toBe('running');
  expect(orca.newest().closed).toBe(false);
});

test('without a limit, and up to it, the task just goes on', async () => {
  await planned(100 * MILLION);
  await round();
  await tokens.round();
  expect(store.task(1).state.kind).toBe('running');
  expect(tokens.of(1)).toMatchObject({ used: 100 * MILLION, limit: null, missing: false });
});

test('what counts is the limit of the task, whatever Settings says', async () => {
  tokenLimit = MILLION;
  await begin();
  store.record(1, { kind: 'limit-set', limit: 3 * MILLION });
  await round();
  writes('chat of agent-1', 'm1', 0.4 * MILLION);
  orca.says(PLAN);
  await round();
  await round();
  expect(store.task(1).state.kind).toBe('running');
  writes('chat of main-1', 'm2', 0.4 * MILLION);
  await lgtm('done', '1', '--run', '2', '--why', 'it filters', '--not-done', 'nothing');
  check = async (_, run) => seen(run, [], false);
  await round();
  await round();
  expect(store.task(1)).toMatchObject({ step: 'do', fails: { check: 1 }, state: { kind: 'needs-you', over: { used: 4 * MILLION, limit: 3 * MILLION } } });
});

test('the checks and the merge of lgtm run also over the limit', async () => {
  tokenLimit = MILLION;
  mergeBy = 'lgtm';
  await lgtm('start', 'Filter the list', '--quick');
  await round();
  writes('chat of main-1', 'm1', MILLION);
  await lgtm('done', '1', '--run', '1', '--why', 'it filters', '--not-done', 'nothing');
  await round();
  expect(store.task(1).state.kind).toBe('your-turn');
  await tokens.round();
  expect(tokens.of(1)!.used).toBe(5 * MILLION);
  store.record(1, { kind: 'approved', parts: [], commit: 'c1' });
  await round();
  await round();
  expect(store.task(1).state.kind).toBe('done');
});

test('a restart of lgtm between two steps still knows what the first one used', async () => {
  tokenLimit = 15 * MILLION;
  await planned(16 * MILLION);
  store.close();
  connect();
  await round();
  expect(store.task(1).state).toMatchObject({ kind: 'needs-you', over: { used: 16 * MILLION } });
});

test('another try lets one step run, and the limit asks again before the one after it', async () => {
  tokenLimit = 15 * MILLION;
  await planned(16 * MILLION);
  await round();
  expect(await lgtm('retry', '1')).toContain('Task 1');
  await round();
  expect(store.task(1)).toMatchObject({ step: 'do', state: { kind: 'running' } });
  await round();
  check = async (_, run) => seen(run, [], false);
  await lgtm('done', '1', '--run', '2', '--why', 'it filters', '--not-done', 'nothing');
  await round();
  await round();
  expect(store.task(1)).toMatchObject({ step: 'do', state: { kind: 'needs-you', over: { limit: 15 * MILLION } } });
});

test('one more step still has the whole hint that you gave before the limit stopped the task', async () => {
  tokenLimit = 15 * MILLION;
  await planned(MILLION);
  await round();
  for (const run of ['2', '3']) {
    await lgtm('done', '1', '--run', run, '--why', 'it can not work', '--failed');
    await round();
  }
  expect(store.task(1).state).toMatchObject({ kind: 'needs-you' });
  await lgtm('retry', '1', '--why', 'Follow the adviser. Use one index.\nKeep the old link too.');
  writes('chat of main-1', 'm2', 4 * MILLION);
  store.record(1, { kind: 'limit-set', limit: MILLION / 2 });
  await round();
  expect(store.task(1).state).toMatchObject({ kind: 'needs-you', over: {} });
  await lgtm('retry', '1');
  await round();
  expect(store.task(1).state.kind).toBe('running');
  expect(await lgtm('here', '1')).toContain('The user said about this new try:\nFollow the adviser. Use one index.\nKeep the old link too.');
});

test('a higher limit in Settings, or none, lets a stopped task go on by itself, and a lower one is what it says', async () => {
  const stopped = async () => {
    await round();
    return store.task(1).state;
  };
  tokenLimit = 15 * MILLION;
  await planned(16 * MILLION);
  expect(await stopped()).toMatchObject({ kind: 'needs-you', over: { limit: 15 * MILLION } });
  const lines = store.history(1).length;
  tokenLimit = 15.5 * MILLION;
  expect(await stopped()).toMatchObject({ kind: 'needs-you', why: 'The task used 16 million weighted tokens, and its limit is 15.5 million', over: { limit: 15.5 * MILLION } });
  await round();
  expect(store.history(1)).toHaveLength(lines);
  tokenLimit = 16 * MILLION;
  expect(await stopped()).toMatchObject({ kind: 'ready' });
  await round();
  expect(store.task(1)).toMatchObject({ step: 'do', state: { kind: 'running' } });
  expect(await lgtm('history', '1')).toContain('The limit is 16 million weighted tokens now, so the task goes on');
});

test('a limit in Settings that is turned off lets a stopped task go on', async () => {
  tokenLimit = 15 * MILLION;
  await planned(16 * MILLION);
  await round();
  expect(store.task(1).state.kind).toBe('needs-you');
  tokenLimit = undefined;
  await round();
  await round();
  expect(store.task(1)).toMatchObject({ step: 'do', state: { kind: 'running' } });
});

test('a limit that you set for the task still counts when the one in Settings changes', async () => {
  tokenLimit = 15 * MILLION;
  await planned(16 * MILLION);
  store.record(1, { kind: 'limit-set', limit: 10 * MILLION });
  await round();
  expect(store.task(1).state).toMatchObject({ kind: 'needs-you', over: { limit: 10 * MILLION } });
  tokenLimit = undefined;
  await round();
  await round();
  expect(store.task(1).state).toMatchObject({ kind: 'needs-you', over: { limit: 10 * MILLION } });
});

test('a transcript that is gone or that lgtm can not read never stops the task, and the count says that something is missing', async () => {
  tokenLimit = 1;
  await begin();
  await round();
  orca.says(PLAN);
  await round();
  await round();
  expect(store.task(1)).toMatchObject({ step: 'do', state: { kind: 'running' } });
  expect(tokens.of(1)).toMatchObject({ used: 0, missing: true, rows: [] });
});

test('a last line that never gets its end makes the count incomplete, and one that gets it later counts', async () => {
  const cut = () => tokens.of(1)!.missing;
  await planned(MILLION);
  const file = join(home, 'projects', 'shop', 'chat of agent-1.jsonl');
  const line = JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(), message: { id: 'last', model: 'claude-opus-5-6', usage: { input_tokens: MILLION, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } } });
  appendFileSync(file, line.slice(0, 50));
  later(SETTLED_MS + 1);
  await tokens.round();
  expect(cut()).toBe(true);
  appendFileSync(file, `${line.slice(50)}\n`);
  await tokens.round();
  expect(tokens.of(1)).toMatchObject({ used: 2 * MILLION, missing: false });
  expect(store.tokens.open()).toEqual([]);
});

test('lgtm reads the end of a chat a little after the step, and then leaves it alone', async () => {
  await planned(MILLION);
  await tokens.round();
  expect(store.tokens.open()).toHaveLength(1);
  writes('chat of agent-1', 'last words', MILLION / 5);
  later(SETTLED_MS + 1);
  await tokens.round();
  expect(store.tokens.open()).toEqual([]);
  expect(tokens.of(1)).toMatchObject({ used: 2 * MILLION, missing: false });
});

/** A task whose Do step has an agent, without a plan before it. */
async function atBuilder(...more: string[]) {
  const { version, team } = readTeamFiles(home).find(({ id }) => id === 'build')!;
  if (team!.steps[1]!.who !== 'builder') saveTeam(home, 'build', version, { ...team!, steps: team!.steps.map((step) => (step.id === 'do' ? { ...step, who: 'builder' } : step)) });
  await lgtm('start', 'Filter the list', '--quick', '--decision', 'Keep the filter', ...more);
  await round();
}
const stateOf = (id = 1) => store.task(id).state;
const shown = (id = 1) => questionOf(store.task(id));
const toldLast = (agent = orca.newest()) => agent.told.at(-1)!;

test('an agent at Do asks you, waits without a reminder, and goes on in the same run with your answer', async () => {
  await atBuilder();
  const mine = orca.newest();
  expect(mine).toMatchObject({ role: 'builder' });
  orca.says('LGTM: asks - Which colour?\nOPTION: Blue\nOPTION: Red');
  await round();
  expect(shown()).toEqual({ question: 'Which colour?', options: ['Blue', 'Red'], number: 1, asker: 'builder' });
  expect(stateOf()).toMatchObject({ kind: 'running', run: 1, agent: { id: 'agent-1' } });
  expect(store.history(1).at(-1)!.what).toBe('builder asks you question 1: Which colour?');
  expect(await lgtm('history', '1')).toContain('Now: Do waits for the user to answer builder. Question 1: Which colour? (Blue / Red) To save an answer, run lgtm decide 1 "the answer" --answer 1,');

  // A night passes, and the process of the agent ends meanwhile.
  later(9 * 3_600_000);
  orca.becomes('gone');
  await round();
  await round();
  expect(mine).toMatchObject({ closed: false, told: [expect.anything()] });
  expect(alertOf(store.task(1), 60_000, Date.now(), store.openTasks())).toBe('amber');

  const messages = orca.wakes.length;
  await lgtm('decide', '1', 'Blue', '--answer', '1');
  expect(alertOf(store.task(1), 60_000, Date.now(), store.openTasks())).toBe('grey');
  await round();
  expect(toldLast(mine)).toContain('The user answered. Each answer is a decision of the task now:\n- Decision 2: Blue\n  Your answer to: Which colour?\n');
  expect(stateOf()).toMatchObject({ kind: 'running', run: 1, agent: { id: 'agent-1' } });
  expect(stateOf()).not.toHaveProperty('asks');
  expect(alertOf(store.task(1), 60_000, Date.now(), store.openTasks())).toBe('grey');
  expect(orca.wakes).toHaveLength(messages);

  orca.says('LGTM: passed - it is blue\nNOT DONE: nothing');
  await round();
  expect(store.task(1).step).not.toBe('do');
  expect(store.history(1).filter(({ kind }) => kind === 'started' || kind === 'passed').slice(0, 2).map(({ why }) => why)).toEqual(['', 'it is blue']);
  expect(orca.agents()).toHaveLength(1);
});

test('an agent can ask twice, and several things at once, and the page shows one after the other', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Dark mode?\nOPTION: Yes\nLGTM: asks - Also on the phone?');
  await round();
  await lgtm('decide', '1', 'Yes', '--answer', '1');
  expect(shown()).toEqual({ question: 'Also on the phone?', number: 2, asker: 'builder' });
  // The same command once more is no answer to the second question.
  await expect(lgtm('decide', '1', 'Yes', '--answer', '1')).rejects.toThrow('Question 1 of task 1 does not wait for an answer now. The open ones are 2. Nothing changed.');
  await round();
  expect(orca.newest().told).toHaveLength(1);
  expect(await lgtm('decide', '1', 'Yes', '--answer=2')).toContain('Saved.');
  await round();
  expect(toldLast()).toContain('- Decision 2: Yes\n  Your answer to: Dark mode?\n- Decision 3: Yes\n  Your answer to: Also on the phone?');

  // The same words again are a new question, and the same answer counts again.
  orca.says('LGTM: asks - Dark mode?');
  await round();
  expect(shown()).toMatchObject({ question: 'Dark mode?', number: 3 });
  expect(store.task(1).runs).toBe(1);
  expect(await lgtm('decide', '1', 'Yes', '--answer', '3')).toContain('Saved.');
  expect(store.task(1).decisions).toHaveLength(3);
  await round();
  expect(toldLast()).toContain('- Decision 2: Yes\n  Your answer to: Dark mode?');
  expect(toldLast()).not.toContain('phone');
});

test('other words of yours are no answer to the agent, which hears them together with the answer', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?');
  await round();
  const said = await lgtm('decide', '1', 'Write all labels in Thai');
  expect(said).toContain('Saved as a decision, and not as an answer to the agent. Task 1: Do waits for the user to answer builder. Question 1: Which colour?');
  expect(shown()?.question).toBe('Which colour?');
  await round();
  expect(orca.newest().told).toHaveLength(1);
  await lgtm('decide', '1', 'Blue', '--answer', '1');
  await round();
  expect(toldLast()).toContain('- Decision 3: Blue\n  Your answer to: Which colour?\n\nThe user also decided this. It answers none of your questions:\n- Decision 2: Write all labels in Thai\n\n');
});

test('a new server keeps waiting for your answer, and then tells the same agent', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?');
  await round();
  store.close();
  connect();
  await round();
  expect(orca.newest().told).toHaveLength(1);
  expect(shown()?.question).toBe('Which colour?');
  await lgtm('decide', '1', 'Blue', '--answer', '1');
  store.close();
  connect();
  await round();
  expect(toldLast()).toContain('Blue');
  expect(stateOf()).toMatchObject({ run: 1, agent: { id: 'agent-1' } });
});

test('when the agent is gone as your answer comes, a fresh one starts at once and reads it among the decisions', async () => {
  await atBuilder();
  const { tellAgent } = orca.host;
  for (const [i, colour] of ['Blue', 'Green'].entries()) {
    orca.says(`LGTM: asks - Is ${colour} right?`);
    await round();
    await lgtm('decide', '1', `${colour} is right`, '--answer', String(i + 1));
    orca.host.tellAgent = async () => Promise.reject(new AgentGone('The agent is gone'));
    await round();
    orca.host.tellAgent = tellAgent;
    expect(store.history(1).at(-1)).toMatchObject({ kind: 'broke', why: 'builder could not get your answer, so a new one begins. The agent is gone' });
    expect(orca.newest().closed).toBe(true);
    expect(store.task(1)).toMatchObject({ step: 'do', fails: {}, state: { kind: 'ready' } });
    await round();
    expect(toldLast()).toContain(`${colour} is right`);
  }
  expect(orca.agents()).toHaveLength(3);
});

test('an answer that one command of Claude could not give is given again, and a fresh agent starts only after several tries', async () => {
  await atBuilder();
  const { tellAgent } = orca.host;
  const fails = async () => Promise.reject(new HostError('Claude gave no answer within a minute'));
  orca.says('LGTM: asks - Which colour?');
  await round();
  await lgtm('decide', '1', 'Blue', '--answer', '1');
  orca.host.tellAgent = fails;
  await round();
  expect(orca.newest().closed).toBe(false);
  orca.host.tellAgent = tellAgent;
  await round();
  expect(orca.newest().told).toHaveLength(1);
  later(RETRY_AFTER_MS);
  await round();
  expect(toldLast()).toContain('Blue');
  expect(stateOf()).toMatchObject({ run: 1, agent: { id: 'agent-1' } });

  orca.says('LGTM: asks - How dark?');
  await round();
  await lgtm('decide', '1', 'Very', '--answer', '2');
  orca.host.tellAgent = fails;
  for (let tries = 1; tries <= 5; tries++) {
    expect(stateOf()).toMatchObject({ run: 1, asks: { open: [], heard: [{ decision: 3 }] } });
    later(RETRY_AFTER_MS);
    await round();
  }
  orca.host.tellAgent = tellAgent;
  expect(orca.newest().closed).toBe(true);
  await round();
  expect(toldLast(orca.agents()[1])).toContain('How dark?');
});

test('an agent that works already is not cut off by its answer, when lgtm stopped right after it told it', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?');
  await round();
  await lgtm('decide', '1', 'Blue', '--answer', '1');
  await orca.host.tellAgent({ id: 'agent-1', chat: 'chat of agent-1' }, 'Blue');
  store.close();
  connect();
  await round();
  expect(orca.newest().told).toHaveLength(2);
  orca.says('LGTM: passed - it is blue\nNOT DONE: nothing');
  await round();
  // lgtm can't know that it heard the answer, so it says it once more.
  expect(toldLast()).toContain('Decision 2: Blue');
  orca.says('LGTM: passed - it is blue\nNOT DONE: nothing');
  await round();
  expect(orca.newest().told).toHaveLength(3);
  expect(store.task(1).step).not.toBe('do');
});

test('a question counts also when the agent is gone before lgtm read it', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?');
  orca.becomes('gone');
  await round();
  expect(shown()?.question).toBe('Which colour?');
});

test('abandoning a task while its agent waits for you, or gets your answer, closes that agent', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?');
  await round();
  await lgtm('abandon', '1', '--why', 'not needed');
  expect(orca.newest().closed).toBe(true);
  await round();
  expect(orca.newest().told).toHaveLength(1);

  await atBuilder();
  orca.says('LGTM: asks - Which colour?');
  await round();
  await lgtm('decide', '2', 'Blue', '--answer', '1');
  const { tellAgent } = orca.host;
  orca.host.tellAgent = async (agent, text) => {
    await lgtm('abandon', '2', '--why', 'not needed');
    await tellAgent(agent, text);
    orca.newest().closed = false;
  };
  await round();
  expect(orca.newest().closed).toBe(true);
  expect(stateOf(2).kind).toBe('abandoned');
});

test('what you decide while the agent gets your answer reaches it too', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?');
  await round();
  await lgtm('decide', '1', 'Blue', '--answer', '1');
  const { tellAgent } = orca.host;
  orca.host.tellAgent = async (agent, text) => {
    orca.host.tellAgent = tellAgent;
    await lgtm('decide', '1', 'No, red');
    await tellAgent(agent, text);
  };
  await round();
  expect(orca.newest().told.slice(1).map((text) => /- (.*)/.exec(text)![1])).toEqual(['Decision 2: Blue', 'Decision 3: No, red']);
  expect(stateOf()).not.toHaveProperty('asks');
});

test('an agent that waits for you leaves its place to another task, and goes on when there is a place again', async () => {
  limits.agentsAtOnce = 1;
  await atBuilder();
  const first = orca.newest();
  await lgtm('start', 'Another', '--quick');
  await round();
  expect(orca.agents()).toHaveLength(1);
  orca.says('LGTM: asks - Which colour?');
  await round();
  await round();
  expect(orca.agents()).toHaveLength(2);

  await lgtm('start', 'A third', '--quick');
  expect(await lgtm('decide', '1', 'Blue', '--answer', '1')).toContain('Do waits for one of the 1 agents at work to finish');
  await round();
  expect(first.told).toHaveLength(1);
  orca.says('LGTM: passed - ok\nNOT DONE: nothing');
  await round();
  await round();
  // It had a place before the third task did.
  expect(toldLast(first)).toContain('Blue');
  expect(orca.agents()).toHaveLength(2);
});

test('a question of your chat and one of the agent both get their answer', async () => {
  await atBuilder();
  await lgtm('ask', '1', 'Which date?');
  orca.says('LGTM: asks - Which colour?');
  await round();
  expect(shown()).toEqual({ question: 'Which date?' });
  expect(await lgtm('decide', '1', 'Today')).toMatch(/^Saved\. /);
  expect(shown()?.question).toBe('Which colour?');
  await lgtm('ask', '1', 'Which place?');
  await lgtm('decide', '1', 'Blue', '--answer', '1');
  expect(shown()).toEqual({ question: 'Which place?' });
  await lgtm('decide', '1', 'Here');
  expect(shown()).toBeNull();
  await round();
  expect(toldLast()).toContain('- Decision 3: Blue\n  Your answer to: Which colour?\n\nThe user also decided this. It answers none of your questions:\n- Decision 2: Today\n  Your answer to: Which date?\n- Decision 4: Here\n  Your answer to: Which place?');
});

test('the limits of tokens and of use work also after a question, and the next agent knows your answer', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?');
  await round();
  store.record(1, { kind: 'limit-set', limit: 1_000 });
  expect(store.task(1)).toMatchObject({ tokenLimit: 1_000, state: { kind: 'running', asks: { open: [{ question: 'Which colour?' }] } } });
  store.record(1, { kind: 'limit-set', limit: null });
  await lgtm('decide', '1', 'Blue', '--answer', '1');
  await round();
  orca.says("You've hit your session limit · resets 11pm (Asia/Bangkok)");
  await round();
  expect(stateOf().kind).toBe('paused');
  later(25 * 3_600_000);
  await round();
  expect(orca.agents()).toHaveLength(2);
  expect(toldLast()).toContain('Blue');
});

test('changes that you ask for after a question go to a fresh agent, which can ask again', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?');
  await round();
  await lgtm('decide', '1', 'Blue', '--answer', '1');
  await round();
  orca.says('LGTM: passed - ok\nNOT DONE: nothing');
  await round();
  await round();
  store.record(1, { kind: 'changes-requested', why: 'Darker' });
  await round();
  expect(toldLast()).toContain('Darker');
  orca.says('LGTM: asks - How dark?');
  await round();
  expect(shown()).toMatchObject({ question: 'How dark?', number: 2 });
  expect(stateOf()).toMatchObject({ agent: { id: 'agent-2' } });
});

test('a result after a question counts, and the question does not', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?\nI found it in the code.\nLGTM: passed - it is blue\nNOT DONE: nothing');
  await round();
  expect(shown()).toBeNull();
  expect(store.task(1).step).not.toBe('do');
});

test('a planner and a reviewer can not ask, and nothing in their brief changed', async () => {
  await begin();
  await round();
  expect(orca.newest().told[0]).not.toMatch(/LGTM: asks|lgtm part|don't push/);
  orca.says('LGTM: asks - Which colour?');
  await round();
  expect(toldLast()).toBe('Your last message has no LGTM line. Send the whole result again, and not in a quote or a code block. Start with "LGTM: passed - why" or "LGTM: failed - why".');
  expect(shown()).toBeNull();
});

test('an agent that went on without your answer, because you wrote in its terminal, is finished when it says so', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?');
  await round();
  orca.says('I look for it.');
  later(60_000);
  await round();
  expect(shown()?.question).toBe('Which colour?');
  orca.says('LGTM: passed - it is blue\nNOT DONE: nothing');
  await round();
  expect(store.task(1).step).toBe('do');
  later(60_000);
  await round();
  expect(shown()).toBeNull();
  expect(store.task(1).step).not.toBe('do');
  expect(store.history(1).slice(-2).map(({ what }) => what)).toEqual(['builder went on without your answer to question 1: Which colour?', 'Do passed']);
});

test('a line that looks like a result in the middle of its work does not end the step of an agent that went on', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?');
  await round();
  orca.says('LGTM: passed - ok');
  orca.becomes('working');
  later(60_000);
  await round();
  expect(store.task(1).step).toBe('do');
  expect(orca.newest().closed).toBe(false);
});

test('a question that the agent asks after your answer reaches you, when lgtm stopped right after it told it', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?');
  await round();
  await lgtm('decide', '1', 'Blue', '--answer', '1');
  await orca.host.tellAgent({ id: 'agent-1', chat: 'chat of agent-1' }, 'Blue');
  orca.says('LGTM: asks - How dark?');
  await round();
  expect(shown()).toMatchObject({ question: 'How dark?', number: 2 });
  expect(orca.newest().told).toHaveLength(2);
  await lgtm('decide', '1', 'Very', '--answer', '2');
  await round();
  expect(toldLast()).toContain('- Decision 2: Blue\n  Your answer to: Which colour?\n- Decision 3: Very\n  Your answer to: How dark?');
});

test('an answer that an older lgtm saved is not asked for again', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?');
  await round();
  await lgtm('decide', '1', 'Blue', '--answer', '1');
  const { state } = store.task(1);
  if (state.kind !== 'running' || !state.agent || !state.asks) throw new Error(state.kind);
  const old = { ...state, agent: state.agent, asks: { ...state.asks, heard: state.asks.heard.map(({ question: _, ...one }) => one) } };
  const event = { kind: 'agent-asked' as const, run: state.run, questions: [{ question: 'Which colour?' }] };
  expect(apply({ ...store.task(1), state: old }, event, 0).state).toEqual(old);
});

test('a new message of the agent replaces all its questions, and one that it asks again keeps its number', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?\nLGTM: asks - Which size?');
  await round();
  orca.says('LGTM: asks - Which size?\nLGTM: asks - Which font?');
  later(60_000);
  await round();
  expect(stateOf()).toMatchObject({ asks: { open: [{ question: 'Which size?', number: 2 }, { question: 'Which font?', number: 3 }] } });
});

test('a question that stands inside another one has an answer of its own', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Dark? Also on the phone?');
  await round();
  await lgtm('decide', '1', 'Yes', '--answer', '1');
  // It asks the shorter one before it heard the answer to the longer one.
  orca.says('LGTM: asks - Dark?');
  await round();
  expect(shown()).toMatchObject({ question: 'Dark?', number: 2 });
  await lgtm('decide', '1', 'Yes', '--answer', '2');
  await round();
  orca.says('LGTM: asks - Dark? Also on the phone?');
  await round();
  await lgtm('decide', '1', 'No', '--answer', '3');
  await round();
  // The last word on "Dark?" is still "Yes", so the same answer is no new decision.
  orca.says('LGTM: asks - Dark?');
  await round();
  await lgtm('decide', '1', 'Yes', '--answer', '4');
  expect(store.task(1).decisions.slice(1).map(({ text, answers }) => [text.split('\n')[0], answers])).toEqual([['Yes', 'Dark? Also on the phone?'], ['Yes', 'Dark?'], ['No', 'Dark? Also on the phone?']]);
});

test('a new message does not show a question again that you answered and the agent did not hear yet', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?\nLGTM: asks - Which size?');
  await round();
  await lgtm('decide', '1', 'Blue', '--answer', '1');
  orca.says('LGTM: asks - Which colour?\nLGTM: asks - Which font?');
  later(60_000);
  await round();
  expect(stateOf()).toMatchObject({ asks: { open: [{ question: 'Which font?', number: 3 }], heard: [{ text: expect.stringContaining('Blue') }] } });
  // Nothing is open any more, so it hears the answer.
  orca.says('LGTM: asks - Which colour?');
  later(60_000);
  await round();
  await round();
  expect(toldLast()).toContain('- Decision 2: Blue\n  Your answer to: Which colour?');
  expect(store.history(1).map(({ what }) => what)).not.toContain('builder asks you ');
});

test('the same question with other options shows the new ones', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?\nOPTION: Blue');
  await round();
  orca.says('LGTM: asks - Which colour?\nOPTION: Blue\nOPTION: Red');
  later(60_000);
  await round();
  expect(shown()).toMatchObject({ options: ['Blue', 'Red'], number: 1 });
  const lines = store.history(1).length;
  later(60_000);
  await round();
  expect(store.history(1)).toHaveLength(lines);
});

test('a question that the agent asked after your answer counts also when its process is gone', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?');
  await round();
  await lgtm('decide', '1', 'Blue', '--answer', '1');
  await orca.host.tellAgent({ id: 'agent-1', chat: 'chat of agent-1' }, 'Blue');
  orca.says('LGTM: asks - How dark?');
  orca.becomes('gone');
  store.close();
  connect();
  await round();
  expect(shown()).toMatchObject({ question: 'How dark?', number: 2 });
  expect(orca.newest().told).toHaveLength(2);
});

test('the last answer to a question is the last decision, also when it was given before', async () => {
  await atBuilder();
  for (const [i, word] of ['Yes', 'No', 'Yes'].entries()) {
    orca.says('LGTM: asks - Dark mode?');
    await round();
    await lgtm('decide', '1', word, '--answer', String(i + 1));
    await round();
  }
  expect(store.task(1).decisions.slice(1).map(({ text }) => text.split('\n')[0])).toEqual(['Yes', 'No', 'Yes']);
});

test('an agent that went on and asks something else shows the new question, and still hears what you said before', async () => {
  await atBuilder();
  orca.says('LGTM: asks - Which colour?\nLGTM: asks - Which size?');
  await round();
  await lgtm('decide', '1', 'Blue', '--answer', '1');
  orca.says('LGTM: asks - Which font?');
  later(60_000);
  await round();
  expect(shown()).toMatchObject({ question: 'Which font?', number: 3 });
  orca.says('LGTM: passed - ok\nNOT DONE: nothing');
  later(60_000);
  await round();
  await round();
  expect(toldLast()).toContain('Decision 2: Blue');
  orca.says('LGTM: passed - ok\nNOT DONE: nothing');
  await round();
  expect(store.task(1).step).not.toBe('do');
});

test('files in no commit: the agent is told once, and is done when it commits them or names them', async () => {
  mergeBy = 'lgtm';
  for (const [i, [files, line]] of ([[[], 'nothing'], [['src/old.ts'], 'src/old.ts was there before']] as const).entries()) {
    leftOut = ['src/new.ts', 'src/old.ts'];
    await atBuilder();
    orca.says('LGTM: passed - ok\nNOT DONE: nothing');
    await round();
    expect(toldLast()).toContain(`These files are in no commit on lgtm/task-${i + 1}, so they are not in the result: src/new.ts, src/old.ts.`);
    expect(store.task(i + 1).step).toBe('do');
    leftOut = [...files];
    orca.says(`LGTM: passed - ok\nNOT DONE: ${line}`);
    await round();
    expect(orca.newest().told).toHaveLength(2);
    expect(store.task(i + 1).step).not.toBe('do');
    await lgtm('abandon', String(i + 1), '--why', 'not needed');
  }
});

test('files in no commit: lgtm goes on after one reminder, and asks nothing for work that failed or that it does not merge', async () => {
  mergeBy = 'lgtm';
  leftOut = ['src/new.ts'];
  await atBuilder();
  orca.says('LGTM: passed - ok\nNOT DONE: nothing');
  await round();
  orca.says('LGTM: passed - still ok\nNOT DONE: nothing');
  await round();
  expect(orca.newest().told).toHaveLength(2);
  expect(store.task(1).step).not.toBe('do');

  await lgtm('abandon', '1', '--why', 'not needed');
  await atBuilder();
  orca.says('LGTM: failed - no');
  await round();
  expect(orca.newest()).toMatchObject({ closed: true, told: [expect.anything()] });
  await lgtm('abandon', '2', '--why', 'not needed');
  mergeBy = 'hand';
  await atBuilder();
  orca.says('LGTM: passed - ok\nNOT DONE: nothing');
  await round();
  expect(orca.newest().told).toHaveLength(1);
});

test('an agent at Do knows the rules for commits, says which part it is at, and never becomes the chat of the task', async () => {
  place = { kind: 'copy', folder: 'C:/shop.worktrees/task-1', branch: 'lgtm/task-1', address: 'task-1.localhost', firstPort: 4300 };
  await atBuilder('--part', 'low | Filter button', '--part', 'low | Saved filters');
  await round();
  const brief = orca.newest().told[0]!;
  for (const rule of ["Work in the task's folder, on the branch lgtm/task-1.", 'Commit the work on that branch, and only files that belong to this task.', "don't push", 'lgtm part 1 1 when you begin', 'LGTM: asks - the question', 'A wrong guess costs more than a question']) expect(brief).toContain(rule);
  expect(brief).not.toMatch(/EnterWorktree|lgtm done/);

  const agent = orca.opens(null, 'chat of agent-1');
  await fromChat(agent, 'part', '1', '1');
  await fromChat(agent, 'part', '1', '1', '--done');
  expect(store.task(1).partWork).toEqual({ p1: { startedAt: expect.any(Number), doneAt: expect.any(Number) } });
  await expect(fromChat(agent, 'ask', '1', 'Which colour?')).rejects.toThrow('end your turn with the line that the brief names');
  // It can save a decision, but it can't say that one needs no proof.
  const wrong = [['mine | Filter the list'], ['Blue', '--answer'], ['--answer', '--under', '1', 'Blue']];
  for (const args of wrong) await expect(fromChat(agent, 'decide', '1', ...args)).rejects.toThrow('only the user can say what needs no proof');
  await lgtm('ask', '1', 'Which colour?');
  for (const args of [...wrong, ['Keep the filter']]) await expect(fromChat(agent, 'decide', '1', ...args)).rejects.toThrow("the user's chat waits for an answer");
  expect(store.task(1).question).toBe('Which colour?');
  await lgtm('decide', '1', '--answer', 'Yes');
  await lgtm('ask', '1', 'Also at night?');
  await lgtm('decide', '1', 'Yes', '--answer');
  expect(store.task(1).decisions.slice(-2).map(({ answers }) => answers)).toEqual(['Which colour?', 'Also at night?']);
  for (const word of ['No', 'Yes']) {
    await lgtm('ask', '1', 'Also at night?');
    await expect(lgtm('decide', '1', word, '--answer', '#1')).rejects.toThrow("the agent's question alone: --answer 1");
    await lgtm('decide', '1', word, '--answer');
  }
  expect(store.task(1).decisions.at(-1)!.text).toMatch(/^Yes/);
  await expect(fromChat(agent, 'done', '1', '--run', '1', '--why', 'ok', '--not-done', 'nothing')).rejects.toThrow('Do is the work of builder');
  await fromChat(agent, 'history', '1');
  expect(store.task(1)).toMatchObject({ chat: { id: 'chat of main-1' } });
  expect(shown()).toBeNull();
});

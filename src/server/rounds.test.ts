import { appendFileSync, mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { NOTHING_KNOWN } from '../core/brief.ts';
import type { ErrorLines } from '../core/error-lines.ts';
import { ADVICE_LATE_MS, HELP } from '../core/help.ts';
import { MOST_ROUNDS } from '../core/loop.ts';
import { FIRST_MODELS } from '../core/models.ts';
import type { Evidence } from '../core/proof.ts';
import { MOST_ON_AUTO } from '../core/rounds.ts';
import { RETRY_AFTER_MS, type Task } from '../core/task.ts';
import type { TestChange } from '../core/test-list.ts';
import { fakeHost } from '../host/fake.ts';
import { addReadyMadeTeams } from '../store/files.ts';
import { openStore, type Store } from '../store/store.ts';
import { readTeamFiles, saveTeam } from '../store/teams.ts';
import { createAdviser } from './adviser.ts';
import { createCommands } from './commands.ts';
import { createDriver, type TestedTogether } from './driver.ts';
import { fakeSwarmFolders } from './fake-swarm.ts';
import { createFacts } from './facts.ts';
import { createModels } from './models.ts';
import { createPost } from './post.ts';
import { createTokens } from './tokens.ts';

const WORKED = 'LGTM: passed - it filters\nSHOWS: 1 | test | keeps the filter\nNOT DONE: nothing';
const CLEAN = 'LGTM: passed - no faults';
const FAULT = 'The filter drops the last row.\nLGTM: failed - one fault in filter.ts:12';
const ADVICE = '**Advice:** the cache keeps the old rows, so clear it first.';
const FACTS = '**Facts:** the cache of zod 4 is known to be stale: https://zod.dev/cache';

let home: string;
let store: Store;
let orca: ReturnType<typeof fakeHost>;
let lgtm: (...args: string[]) => Promise<string>;
/** One round of the server, with the adviser. */
let round: () => Promise<void>;
let driverOnly: () => Promise<void>;
/** What the adviser learns about the limit of tokens, when it is not `over`. */
let countTokens: (id: number) => Promise<{ used: number; limit: number } | null>;
/** The limit in Settings. */
let inSettings: number | undefined;
let tokens: ReturnType<typeof createTokens>;
/** The tests that fail from now on. */
let failing: string[];
/** What the type check finds from now on, or null when it is no check of the project. */
let typeErrors: ErrorLines | null;
let version: string;
let steady: boolean;
let hasBuilder: boolean;
/** The agents other than the builder that are not installed. */
let absent: string[];
let testChange: TestChange | null;
let over: { used: number; limit: number } | null;
let agentsAtOnce: number;
let testTogether: (run: number) => Promise<TestedTogether>;

/** What the checks print when a test fails. */
let output = '';
const PRINTS = 'expected 1, got 2 for Jane\nTypeError: cache.get is not a function';
const seen = (run: number, { shows }: Pick<Task, 'shows'>): Evidence => ({
  run, at: Date.now(), version, steady,
  checks: [{ name: 'Tests', command: 'npm test', ok: !failing.length, seconds: 1, log: '', end: failing.length ? output : '', tests: { passed: 3, failed: failing.length, ...(failing.length && { names: failing }) } },
    ...(typeErrors ? [{ name: 'Types', command: 'tsc', ok: false, seconds: 1, log: '', end: 'see the log\n'.repeat(60), errors: typeErrors }] : [])],
  shows: shows.map((one) => ({ ...one, result: 'passed', note: '', pictures: [] })),
});

function connect() {
  const limits = { get agentsAtOnce() { return agentsAtOnce; }, openTasksPerProject: () => 5 };
  store = openStore(join(home, 'lgtm.db'), { limits, secretsOf: () => ['s3cret'] });
  const post = createPost({ store, runs: orca.runs });
  const models = createModels({ task: store.task, list: () => FIRST_MODELS, inFile: () => null, newestCommit: async () => null, foundIn: async () => [] });
  const knownFor = () => NOTHING_KNOWN;
  tokens = createTokens({ store, folders: () => [home], limit: () => inSettings });
  const adviser = createAdviser({ store, tokens: { over: (id) => countTokens(id) }, host: orca.host, limits, knowledge: { for: knownFor }, wiki: () => null, lessonsAfter: () => null, factsOf: createFacts(() => ({ name: 'Shop', folder: 'C:/shop' })), folderOf: () => 'C:/shop' });
  const driver = createDriver({ swarm: fakeSwarmFolders(),
    store, host: orca.host, post, chats: orca.chats, limits, letIn: async () => {}, makePlace: async () => {}, check: async (task, run) => seen(run, task), versionOf: async () => version, commitOf: async () => `c${store.task(1).runs}`,
    baseOf: async (_, base) => base, origin: { look: async () => ({ state: 'merged' }), mergeThere: async () => ({ state: 'merged' }), follow: async () => '', leave: async () => {} },
    testTogether: async (_task, _commit, run) => testTogether(run), merge: async () => ({ state: 'merged', into: 'main' }), proofOf: () => 'C:/proof', factsOf: createFacts(() => ({ name: 'Shop', folder: 'C:/shop' })), isInstalled: (agent) => !absent.includes(agent), knownFor, leftOut: async () => [], testsOf: async () => testChange, models, tokens: { over: (id) => (over ? Promise.resolve(over) : tokens.over(id)), limitOf: tokens.limitOf },
  });
  const command = createCommands({
    home, store, post, limits, stopWork: driver.stop, versionOf: async () => version, leftOut: async () => [], removeCopy: async () => {},
    startFrom: async () => ({ into: 'main', main: 'main', leaves: [], numbered: 0 }), targetOf: async () => 'main',
    findProject: async () => ({ id: 'shop', project: { name: 'Shop', folder: 'C:/shop', team: 'build', checks: [], env_files: 'leave' as const, merge: 'lgtm' as const, pull_request: { then: 'you' as const, how: 'merge' as const }, open_tasks_per_project: 3, silent_minutes: 10 }, isNew: false }),
    choosePlace: async () => ({ kind: 'normal', folder: 'C:/shop' }), knownFor, askAdviser: adviser.ask, readTasks: adviser.readTasks, models, tokens, isInstalled: (agent) => (agent === 'builder' ? hasBuilder : !absent.includes(agent)),
  });
  lgtm = (...args) => command({ args: args[0] === 'start' && !args.includes('--handover') ? [...args, '--handover', 'Nothing was rejected'] : args, cwd: 'C:/shop', terminal: 'main-1', claude: orca.pidIn('main-1') });
  driverOnly = driver.round;
  round = async () => {
    if (writes) leavesTranscripts();
    await driver.round();
    await adviser.round();
  };
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-rounds-'));
  addReadyMadeTeams(home);
  orca = fakeHost();
  orca.opens('main-1');
  [failing, version, steady, hasBuilder, absent, testChange, over, agentsAtOnce] = [[], 'v1', true, true, [], null, null, 2];
  countTokens = async (id) => over ?? tokens.over(id);
  inSettings = undefined;
  writes = true;
  typeErrors = null;
  output = PRINTS;
  testTogether = async (run) => ({ state: 'tested', into: 'main', commit: 'm1', evidence: seen(run, { shows: [] }) });
  connect();
});
afterEach(() => {
  store.close();
  vi.useRealTimers();
});

/** Whether Claude writes transcripts that lgtm can read. */
let writes = true;
/** Each agent said something, which weighs nothing here. */
function leavesTranscripts(): void {
  for (let i = 1; i <= orca.agents().length; i++) saysIn(`chat of agent-${i}`, 'hello', 0);
}
function saysIn(chat: string, message: string, weighted: number): void {
  const folder = join(home, 'projects', 'shop');
  mkdirSync(folder, { recursive: true });
  const said = { id: `${message} of ${chat}`, model: 'claude-opus-5-6', usage: { input_tokens: 0, output_tokens: weighted / 5, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 } };
  appendFileSync(join(folder, `${chat}.jsonl`), `${JSON.stringify({ type: 'assistant', timestamp: new Date().toISOString(), message: said })}\n`);
}

const later = (ms: number) => vi.useFakeTimers({ now: Date.now() + ms, toFake: ['Date'] });
const task = () => store.task(1);
const roundsSeen = () => (task().rounds ?? []).map(({ number, step, failed }) => `${number} ${step}: ${failed.map(({ name }) => name).join(', ')}`);
const why = () => { const { state } = task(); return state.kind === 'needs-you' ? state.why : state.kind; };
const working = () => orca.agents().filter(({ closed }) => !closed).map(({ role }) => role);

/** Lets the server go round until this agent is at work, and gives what it was told. */
async function until(role: string): Promise<string> {
  for (let i = 0; i < 8; i++) {
    const agent = orca.newest();
    if (agent?.role === role && !agent.closed && agent.state === 'working') return agent.told[0]!;
    await round();
  }
  throw new Error(`${role} did not start. Now ${task().step} ${why()}, and ${working().join(', ') || 'nobody'} works`);
}
async function start(...more: string[]) {
  const said = await lgtm('start', 'Filter the list', '--decision', 'Keep the filter', '--loop', '5', ...more);
  await until('tech-lead');
  orca.says('LGTM: passed - ok');
  await round();
  return said;
}
/** The worker of a round finishes, and these tests fail after it. */
async function tries(...names: string[]): Promise<string> {
  const told = await until('builder');
  failing = names;
  orca.says(WORKED);
  await round();
  await round();
  return told;
}
async function reviewed(answer: string): Promise<string> {
  const told = await until('code-reviewer');
  orca.says(answer);
  await round();
  return told;
}
async function advised(text = ADVICE): Promise<string> {
  const told = await until('adviser');
  orca.says(text);
  await round();
  return told;
}

async function researched(text = FACTS): Promise<string> {
  const told = await until('researcher');
  orca.says(text);
  await round();
  return told;
}
/** The agents of a brainstorm that are at work. */
const thinking = () => orca.agents().filter(({ role, title, closed }) => role === 'tech-lead' && title.includes('proposal') && !closed);
/** Each of them answers with one of these, the first one first. */
async function proposed(...texts: string[]): Promise<string[]> {
  const told: string[] = [];
  for (const text of texts) {
    for (let i = 0; i < 8 && !thinking().length; i++) await round();
    const [first] = thinking();
    told.push(first!.told[0]!);
    Object.assign(first!, { state: 'idle', answer: text });
    await round();
  }
  return told;
}
const IDEAS = ['**Proposal:** clear it on save', '**Proposal:** keep no cache', '**Proposal:** the test is wrong'];
/** The same test fails again and again, until the loop would ask the one after these. */
async function triesAfter(...helps: (() => Promise<unknown>)[]) {
  await tries('sorts');
  for (const help of [async () => {}, ...helps]) {
    await help();
    await tries('sorts');
  }
}
const helpOfRounds = () => task().rounds!.map(({ help }) => help);
const given = (text: string) => ({ rung: 'adviser', answers: [{ text }] });

test('a goal that is reached in the first round comes to you once, and code review does not come again after your yes', async () => {
  const said = await start();
  expect(said).toContain('It works in a loop of up to 5 rounds.');
  expect(said).toContain('Steps: Plan');
  const told = await tries();
  expect(told).toContain('this is round 1 of 5');
  expect(told).not.toContain('The earlier rounds');
  expect(told).toContain('Never remove, skip or weaken a test');
  expect(told).toContain('A decision you name nothing for makes this round fail');
  expect(await reviewed(CLEAN)).not.toContain('FIX FIRST');
  expect(task()).toMatchObject({ step: 'you', state: { kind: 'your-turn' } });
  expect(task().rounds).toBeUndefined();
  expect(orca.wakes).toEqual([]);

  store.record(1, { kind: 'approved', parts: [], commit: 'c9' });
  await round();
  expect(task().state.kind).toBe('done');
  expect(orca.agents().map(({ role }) => role)).toEqual(['tech-lead', 'builder', 'code-reviewer']);
});

test('a goal that is reached in the third round keeps what failed before, and each worker is a fresh one', async () => {
  await start();
  await tries('sorts', 'filters');
  const second = await tries('sorts');
  expect(second).toContain('this is round 2 of 5');
  expect(second).toContain('- Round 1. The worker said: it filters. Check failed: the test "sorts", the test "filters"');
  expect(second).toContain('expected 1, got 2');
  const third = await tries();
  expect(third).toContain('- Round 1. The worker said');
  expect(third).toContain('- Round 2. The worker said: it filters. Check failed: the test "sorts"');
  await reviewed(CLEAN);
  expect(task().state.kind).toBe('your-turn');
  expect(roundsSeen()).toEqual(['1 check: sorts, filters', '2 check: sorts']);
  expect(task().rounds![0]).toMatchObject({ did: 'it filters', commit: 'c3' });
  expect(orca.agents().filter(({ role }) => role === 'builder')).toHaveLength(3);
  expect(store.history(1).map(({ what }) => what)).toContain('Check failed in round 2 of 5');
});

test('a team without a code reviewer has no code review in its goal', async () => {
  await lgtm('start', 'Find sources', '--team', 'research', '--loop', '5');
  await until('researcher');
  orca.says('LGTM: passed - ok');
  await round();
  const told = await until('researcher');
  expect(told).toContain('The goal: all checks pass, and lgtm sees something that shows each decision.\n');
  expect(told).not.toContain('code review');
});

test('when the rounds are used up the task needs you, and another try counts from one', async () => {
  await start('--loop', '2');
  await tries('sorts', 'filters');
  await tries('sorts');
  expect(why()).toBe('Both rounds are used, and the goal is not reached. Failed last: the test "sorts"');
  expect(task().advice).toBeUndefined();
  const history = await lgtm('history', '1');
  expect(history).toContain('Round 1. The worker said: it filters. Check failed');

  await lgtm('retry', '1', '--why', 'Sort by name');
  const told = await tries('sorts');
  expect(told).toContain('this is round 1 of 2');
  expect(told).toContain('- Earlier, round 2. The worker said');
  expect(told).toContain('The user said about this new try:\nSort by name');
  expect(roundsSeen()).toHaveLength(3);
  expect(task()).toMatchObject({ step: 'do', roundsBefore: 2 });
});

test('the same test fails twice, so the next worker gets advice, and then it is fixed', async () => {
  await start();
  await tries('sorts');
  await tries('sorts');
  const asked = await advised(`${ADVICE} The key is s3cret.`);
  expect(asked).toContain('lgtm asks for the next worker of a loop');
  expect(asked).toContain('- Round 2. The worker said: it filters. Check failed: the test "sorts"');
  expect(asked).toContain('The worker of the next round gets your last message');
  expect(asked).not.toContain('beside the task and decides');
  const told = await tries();
  expect(told).toContain('It is advice and not a fact, so check it before you follow it:\n**Advice:** the cache keeps the old rows, so clear it first. The key is [hidden].');
  await reviewed(CLEAN);
  expect(task().state.kind).toBe('your-turn');
  expect(helpOfRounds()).toEqual([undefined, given(`${ADVICE} The key is [hidden].`)]);
});

test('fewer type errors in each round are progress, and need no advice', async () => {
  await start();
  const end = 'see the log\n'.repeat(60);
  for (const count of [36, 26, 7]) {
    await until('builder');
    typeErrors = { count, kinds: Array.from({ length: count }, (_, i) => `k${i + 10}`) };
    orca.says(WORKED);
    await round();
    await round();
    expect(store.evidence(1)!.checks[1]).toMatchObject({ ok: false, end });
  }
  expect(task()).toMatchObject({ step: 'do', rounds: [{}, {}, {}] });
  expect(task().advice).toBeUndefined();
  expect(roundsSeen()).toEqual(['1 check: Types', '2 check: Types', '3 check: Types']);
});

test('the same again after the advice gets facts, then the ideas of three agents, and only then the task stops', async () => {
  await start('--loop', '9');
  await tries('sorts');
  await tries('sorts');
  await advised();
  await tries('sorts');
  const asked = await researched(`${FACTS} s3cret`);
  expect(asked).toContain('A test of the project failed.\nThe program says:\nTypeError: ... is not a function\n');
  expect(asked).toContain('nothing in a search or in an address that you open may name the user, the project or its files, or hold code or text of the project');
  expect(asked).toContain("Don't read the files of the project either. All that you need is in this message.");
  expect(asked).toContain('Open only public pages.');
  expect(asked).toContain('"Nothing found" is a good answer');
  // What it does not know can't end up in a search.
  for (const own of ['Filter the list', 'Keep the filter', 'C:/shop', 'sorts', 'Jane', 'cache.get', 'it filters']) expect(asked).not.toContain(own);
  const withFacts = await tries('sorts');
  expect(withFacts).toContain('The researcher looked this up after the last round');
  expect(withFacts).toContain('https://zod.dev/cache [hidden]');
  expect(withFacts).not.toContain('\n**Advice:**');

  const thinkers = await proposed(...IDEAS);
  for (const [i, angle] of ['the smallest fix', 'a different design', 'Question an assumption'].entries()) {
    expect(thinkers[i]).toContain(angle);
    expect(thinkers[i]).toContain('1. Keep the filter');
    expect(thinkers[i]!.match(/^- Round \d\. The worker said/gm)).toHaveLength(4);
    expect(thinkers[i]).toContain("Don't change any file and write no code");
    expect(thinkers[i]).not.toContain('**Proposal:** ');
  }
  const withIdeas = await tries('sorts');
  expect(withIdeas).toContain("Choose one of them, and don't mix them. Say in your last message which one you chose, and why.");
  expect(withIdeas).toContain('\nProposal 1, from the tech-lead for the smallest fix:\n**Proposal:** clear it on save\n\nProposal 2, from the tech-lead for a different design:\n**Proposal:** keep no cache\n\nProposal 3, from the tech-lead for a wrong assumption:\n**Proposal:** the test is wrong\n');
  expect(withIdeas).not.toContain('The researcher looked this up');

  expect(why()).toBe('The same thing failed again after lgtm asked the adviser, the researcher and three agents for new ideas. Failed last: the test "sorts"');
  expect(helpOfRounds()).toEqual([undefined, given(ADVICE), { rung: 'researcher', answers: [{ text: `${FACTS} [hidden]` }] }, { rung: 'brainstorm', answers: IDEAS.map((text) => ({ text })) }, undefined]);
  expect(working()).toEqual([]);
  const said = store.history(1).map(({ what }) => what);
  for (const line of ['Check failed in round 3 of 9, so lgtm asks the researcher', 'The researcher answered', 'The tech-lead for a different design answered']) expect(said).toContain(line);
});

test('when something else fails in each round, the adviser helps each time, until the rounds are used up', async () => {
  await start('--loop', '4');
  await tries('a');
  for (const name of ['b', 'c']) {
    await tries(name);
    await advised();
  }
  await tries('d');
  expect(why()).toContain('All 4 rounds are used');
  expect(roundsSeen()).toEqual(['1 check: a', '2 check: b', '3 check: c', '4 check: d']);
});

test('a failed code review begins the next round with its whole message, and two in a row ask the adviser', async () => {
  await start();
  await tries();
  await reviewed(FAULT);
  const told = await tries();
  expect(told).toContain('Code review failed: Code review: one fault in filter.ts:12');
  expect(told).toContain('The filter drops the last row.');
  await reviewed(FAULT);
  expect(task()).toMatchObject({ step: 'do', fails: {}, rounds: [{ step: 'review', commit: 'c4' }, { help: { rung: 'adviser', answers: [null] } }] });
  await advised();
  await tries();
  await reviewed(CLEAN);
  expect(task().state.kind).toBe('your-turn');
});

test('failed code reviews alone never stop the loop before its rounds are used, and the adviser helps after each two', async () => {
  await start();
  for (let i = 1; i <= 5; i++) {
    await tries();
    await reviewed(`Fault number ${i}.\nLGTM: failed - fault ${i}`);
    if (i === 2 || i === 4) await advised();
  }
  expect(why()).toBe('All 5 rounds are used, and the goal is not reached. Failed last: Code review: fault 5');
  expect(helpOfRounds()).toEqual([undefined, given(ADVICE), undefined, given(ADVICE), undefined]);
});

test('from its second look on the reviewer first says whether the earlier faults are gone, until a review finds none', async () => {
  await start();
  await tries();
  expect(await reviewed(FAULT)).not.toContain('Code review of this task failed before');
  await tries('sorts');
  await advised();
  await tries();
  const told = await until('code-reviewer');
  expect(told).toContain('Code review of this task failed before. Say first for each fault below whether it is gone');
  expect(told).toContain('\nReview 1: one fault in filter.ts:12\nThe filter drops the last row.');
  // It finds no fault, and the round fails all the same.
  version = 'v2';
  await reviewed(CLEAN);
  expect(roundsSeen().at(-1)).toBe('3 review: Files changed after the checks');
  await advised();
  await tries();
  expect(await reviewed(CLEAN)).not.toContain('failed before');
});

test('a decision without proof makes the round fail, and the failure names it', async () => {
  await start('--decision', 'Show the newest first');
  await tries();
  expect(roundsSeen()).toEqual(['1 check: 2. Show the newest first']);
  const told = await until('builder');
  expect(told).toContain('Failed: no proof for decision 2. Show the newest first');
  orca.says(WORKED.replace('NOT DONE', 'SHOWS: 2 | page | /list | the newest is on top\nNOT DONE'));
  await round();
  await reviewed(CLEAN);
  expect(task().state.kind).toBe('your-turn');
});

test('a decision that only you can judge never costs a round, also together with "under"', async () => {
  await start('--decision', 'mine | It feels calm', '--decision', 'mine, under 2 | Also on the phone', '--decision', 'under 2 | mine | And at night');
  expect(task().decisions.slice(1)).toMatchObject([{ text: 'It feels calm', mine: true }, { text: 'Also on the phone', after: 'd2', mine: true }, { text: 'And at night', after: 'd2', mine: true }]);
  const told = await tries();
  expect(told).toContain('2. It feels calm (only the user can judge it)\n3. Also on the phone (follows from 2, only the user can judge it)');
  await reviewed(CLEAN);
  expect(task().state.kind).toBe('your-turn');
  expect(await lgtm('history', '1')).toContain('It feels calm (only the user can judge it): yours to judge');
});

test('a wrong way to mark a decision starts nothing', async () => {
  for (const wrong of ['mine | ', 'under 1, under 1 | x', 'under x | y']) await expect(lgtm('start', 'One', '--decision', 'first', '--decision', wrong)).rejects.toThrow('"mine, under 1 | text"');
  await expect(lgtm('start', 'One', '--decision', 'mine, under 1 | x')).rejects.toThrow("can't follow from itself");
});

test('a team without the adviser stops where lgtm would ask it', async () => {
  const { team, version: file } = readTeamFiles(home).find(({ id }) => id === 'build')!;
  saveTeam(home, 'build', file, { ...team!, adviser: false });
  await start();
  await tries('sorts');
  await tries('sorts');
  expect(why()).toBe('The last rounds brought it no further, and this team does not ask the adviser. Failed last: the test "sorts"');
  expect(task().advice).toBeUndefined();
});

test('an adviser that takes too long is not waited for, also when only one agent may work', async () => {
  agentsAtOnce = 1;
  await start();
  await tries('sorts');
  await tries('sorts');
  await until('adviser');
  expect(await lgtm('history', '1')).toContain('Now: Do waits for the adviser');
  later(ADVICE_LATE_MS + 1_000);
  await round();
  expect(working()).toEqual(['builder']);
  const told = await until('builder');
  expect(told).toContain('this is round 3 of 5');
  expect(told).not.toContain('The adviser said');
  expect(helpOfRounds().at(-1)).toEqual({ rung: 'adviser', answers: [{ none: 'No answer in 2 minutes' }] });
});

test('an adviser that finds no free place still gives its advice later, and other tasks do not take its place', async () => {
  agentsAtOnce = 1;
  await start();
  await tries('sorts');
  await until('builder');
  const mine = orca.newest();
  await lgtm('start', 'Another', '--loop', '5');
  orca.says(WORKED);
  failing = ['sorts'];
  // The other task takes the only place while the checks of this one run.
  await driverOnly();
  await driverOnly();
  expect(mine.closed).toBe(true);
  expect(working()).toEqual(['tech-lead']);
  expect(task().advice).toMatchObject({ kind: 'asked' });
  await round();
  later(ADVICE_LATE_MS + 60 * 60_000);
  await round();
  expect(await lgtm('history', '1')).toContain('Now: Do waits for the adviser, which waits for one of the 1 agents at work to finish');
  orca.says('LGTM: passed - ok');
  await round();
  await round();
  expect(working()).toEqual(['adviser']);
  orca.says(ADVICE);
  await round();
  const builders = () => orca.agents().filter(({ told }) => told[0]!.includes('The adviser said this'));
  for (let i = 0; i < 6 && !builders().length; i++) {
    if (orca.newest().state === 'working') orca.says(WORKED);
    await round();
  }
  expect(builders()).toHaveLength(1);
});

test('a request that the adviser can not even get does not hold the next round up', async () => {
  await start();
  await tries('sorts');
  countTokens = async () => { throw new Error('The tokens can not be read'); };
  await tries('sorts');
  countTokens = async () => null;
  expect(await until('builder')).toContain('this is round 3 of 5');
  expect(store.history(1).map(({ why }) => why)).toContain('The tokens can not be read');
});

/** The newest agent of a brainstorm, or the one that helps alone, is gone. */
async function goes(role: string) {
  await until(role);
  orca.becomes('gone');
  await round();
}

test('help that failed is not asked again for the same failure, so the next one is its turn, and the loop still ends', async () => {
  await start('--loop', '9');
  await triesAfter(() => goes('adviser'), () => goes('researcher'));
  for (let i = 0; i < 3; i++) {
    for (let n = 0; n < 8 && !thinking().length; n++) await round();
    Object.assign(thinking()[0]!, { state: 'gone' });
    await round();
  }
  const told = await tries('sorts');
  expect(told).not.toMatch(/The researcher looked|[Pp]roposals? came/);
  expect(why()).toContain('The same thing failed again after lgtm asked the adviser, the researcher and three agents for new ideas.');
  const gone = (who: string) => ({ none: `The ${who} stopped before it answered` });
  expect(helpOfRounds().slice(1, 4)).toEqual([{ rung: 'adviser', answers: [gone('adviser')] }, { rung: 'researcher', answers: [gone('researcher')] }, { rung: 'brainstorm', answers: [gone('tech-lead'), gone('tech-lead'), gone('tech-lead')] }]);
  expect(store.history(1).map(({ what }) => what)).toContain('Nothing came from the researcher');
});

test('a researcher that takes too long is stopped after 10 minutes, and the round goes on without it', async () => {
  await start('--loop', '9');
  await triesAfter(advised);
  await until('researcher');
  later(HELP.researcher.lateMs - 1_000);
  await round();
  expect(working()).toEqual(['researcher']);
  later(2_000);
  await round();
  await round();
  expect(working()).toEqual(['builder']);
  expect(helpOfRounds().at(-1)).toEqual({ rung: 'researcher', answers: [{ none: 'No answer in 10 minutes' }] });
});

test('with one agent at once the three of a brainstorm come one after the other, and a late one does not stop the rest', async () => {
  agentsAtOnce = 1;
  await start('--loop', '9');
  await triesAfter(advised, researched);
  for (const text of [IDEAS[0], null, IDEAS[2]]) {
    for (let i = 0; i < 8 && !thinking().length; i++) await round();
    expect(working()).toEqual(['tech-lead']);
    expect(await lgtm('history', '1')).toContain('Now: Do waits for the ideas of three agents\n');
    if (text) Object.assign(thinking()[0]!, { state: 'idle', answer: text });
    else later(HELP.brainstorm.lateMs + 1_000);
    // The next one starts in the same look of the server or in the one after it.
    if (text === IDEAS[2]) await round();
    else for (const before = thinking()[0]; thinking()[0] === before; ) await round();
  }
  expect(helpOfRounds().at(-1)!.answers).toEqual([{ text: IDEAS[0] }, { none: 'No answer in 5 minutes' }, { text: IDEAS[2] }]);
  const told = await until('builder');
  expect(told).toContain('These 2 proposals came after the last round');
  expect(told).toContain('Proposal 2, from the tech-lead for a wrong assumption:\n');
});

test('a restart in the middle of a brainstorm keeps the answer that is there, and goes on with the same agents', async () => {
  agentsAtOnce = 4;
  await start('--loop', '9');
  await triesAfter(advised, researched);
  await round();
  expect(working()).toEqual(['tech-lead', 'tech-lead', 'tech-lead']);
  await proposed(IDEAS[0]!);
  const before = orca.agents().length;
  store.close();
  connect();
  await round();
  expect(working()).toHaveLength(2);
  await proposed(...IDEAS.slice(1));
  expect(orca.agents()).toHaveLength(before);
  expect(helpOfRounds().at(-1)!.answers).toEqual(IDEAS.map((text) => ({ text })));
  expect(await until('builder')).toContain('These 3 proposals');
});

test('the agents of a brainstorm stop when the task ends, also after a restart', async () => {
  agentsAtOnce = 4;
  await start('--loop', '9');
  await triesAfter(advised, researched);
  await round();
  await proposed(IDEAS[0]!);
  store.close();
  connect();
  await lgtm('abandon', '1', '--why', 'not needed');
  await round();
  expect(working()).toEqual([]);
  expect(helpOfRounds().at(-1)!.answers).toEqual([{ text: IDEAS[0] }, { none: 'The task went on before it answered' }, { none: 'The task went on before it answered' }]);
});

test('help whose agent is not installed is left out, and the page says so', async () => {
  absent = ['researcher'];
  await start('--loop', '9');
  await triesAfter(advised);
  await round();
  expect(thinking()).not.toHaveLength(0);
  expect(task().rounds!.at(-1)).toMatchObject({ help: { rung: 'brainstorm' }, leftOut: ['researcher'] });
  expect(orca.agents().map(({ role }) => role)).not.toContain('researcher');
});

test('an adviser that gives nothing does not hold the next round up', async () => {
  await start();
  await tries('sorts');
  await tries('sorts');
  await until('adviser');
  orca.becomes('gone');
  await round();
  expect(await until('builder')).not.toContain('The adviser said');
});

test('a new server goes on between two rounds and while the adviser works', async () => {
  const restart = () => { store.close(); connect(); };
  await start();
  await tries('sorts');
  restart();
  await tries('sorts');
  await until('adviser');
  restart();
  await round();
  expect(working()).toEqual(['adviser']);
  orca.says(ADVICE);
  await round();
  expect(await until('builder')).toContain('clear it first');
  expect(roundsSeen()).toHaveLength(2);
});

test('an adviser from before a restart stops when the next round begins without it', async () => {
  await start();
  await tries('sorts');
  await tries('sorts');
  await until('adviser');
  store.close();
  connect();
  later(ADVICE_LATE_MS + 1_000);
  // The builder starts before the new server looks at the adviser.
  await round();
  expect(working()).toEqual(['builder']);
});

test('a program that fails, the usage limit and a question cost no round', async () => {
  await start();
  await until('builder');
  orca.becomes('gone');
  await round();
  expect(task().state.kind).toBe('paused');
  later(RETRY_AFTER_MS + 1_000);
  await until('builder');
  orca.says("You've hit your session limit · resets 11:59pm");
  await round();
  expect(task().state.kind).toBe('paused');
  later(25 * 60 * 60_000);
  await until('builder');
  orca.says('LGTM: asks - Which colour?');
  await round();
  await round();
  expect(task().state).toMatchObject({ kind: 'running', asks: { open: [{ question: 'Which colour?' }] } });
  await lgtm('decide', '1', 'Blue', '--answer', '1');
  await round();
  expect(task().rounds).toBeUndefined();
  await tries();
  await reviewed(CLEAN);
  expect(task()).toMatchObject({ step: 'you', state: { kind: 'your-turn' } });
});

test('an answer to a question needs no proof, and any other decision during the loop does, unless only you can judge it', async () => {
  await start();
  await until('builder');
  orca.says('LGTM: asks - May I delete the old cache file?');
  await round();
  await lgtm('decide', '1', 'Yes', '--answer', '1');
  await lgtm('ask', '1', 'Which date?');
  await lgtm('decide', '1', 'Today', '--answer');
  await lgtm('decide', '1', 'mine | It feels calm');
  await lgtm('decide', '1', 'mine, under 1 | Also on the phone');
  await lgtm('decide', '1', 'Sort by name');
  expect(task().decisions.slice(1)).toMatchObject([{ answers: 'May I delete the old cache file?' }, { text: 'Today\nYour answer to: Which date?', answers: 'Which date?' }, { text: 'It feels calm', mine: true }, { after: 'd1', mine: true }, { text: 'Sort by name' }]);
  expect(await lgtm('history', '1')).toContain('You decided, and only you can judge it: It feels calm');
  await tries();
  expect(roundsSeen()).toEqual(['1 check: 6. Sort by name']);
  const told = await until('builder');
  expect(told).toContain('makes this round fail, except one that only the user can judge, and the answers to questions: 2, 3.');
  await expect(lgtm('decide', '1', 'mine | ')).rejects.toThrow('"mine | text"');
  // The same words again with the mark say who judges it.
  await lgtm('decide', '1', 'mine | Sort by name');
  expect(task().decisions).toHaveLength(6);
  await tries();
  await reviewed(CLEAN);
  expect(task().state.kind).toBe('your-turn');
});

test('a requirement that comes in while a question of the chat is open needs proof, and the answer on the page does not', async () => {
  await start();
  await lgtm('ask', '1', 'May I delete the old cache file?');
  await lgtm('decide', '1', 'The list must export to CSV');
  expect(task().decisions.at(-1)).not.toHaveProperty('answers');
  await expect(lgtm('decide', '1', 'Yes', '--answer')).rejects.toThrow('No question of your chat waits for an answer in task 1. Leave out --answer, and write "mine | text"');
  await tries();
  expect(roundsSeen()).toEqual(['1 check: 2. The list must export to CSV']);
});

test('a team without the adviser goes on after failed reviews until its rounds are used up', async () => {
  const { team, version: file } = readTeamFiles(home).find(({ id }) => id === 'build')!;
  saveTeam(home, 'build', file, { ...team!, adviser: false });
  await start();
  for (let i = 1; i <= 5; i++) {
    expect(task()).toMatchObject({ step: 'do' });
    await tries();
    await reviewed(FAULT);
  }
  expect(why()).toContain('5');
  expect(task().state.kind).toBe('needs-you');
});

test('a stop by the limit of tokens costs no round', async () => {
  await start();
  await tries('sorts');
  over = { used: 9_000_000, limit: 8_000_000 };
  await round();
  expect(task().state).toMatchObject({ kind: 'needs-you', over });
  over = null;
  store.record(1, { kind: 'one-more-step' });
  expect(await until('builder')).toContain('this is round 2 of 5');
});

test('a code review that is tried again alone still says what the worker did', async () => {
  await start();
  await tries('sorts');
  await tries();
  for (let i = 0; i < 2; i++) {
    await until('code-reviewer');
    orca.becomes('gone');
    await round();
    later(RETRY_AFTER_MS + 1_000);
  }
  expect(task()).toMatchObject({ step: 'review', state: { kind: 'needs-you', unjudged: true } });
  await lgtm('retry', '1');
  await reviewed(FAULT);
  expect(await until('builder')).toContain('- Round 1. The worker said: it filters. Code review failed');
});

test('what the brief had to cut can be read with lgtm history, also after the step', async () => {
  const long = `${'a line of the plan\n'.repeat(1_200)}the end of the plan`;
  await lgtm('start', 'Filter the list', '--decision', 'Keep the filter', '--loop', '5', '--handover', `${'what was rejected\n'.repeat(1_100)}the end of the handover`);
  await until('tech-lead');
  orca.says(`LGTM: passed - ok\n${long}`);
  await round();
  const told = await until('builder');
  expect(told).toContain('(cut. All of it: lgtm history 1 --whole)');
  expect(told).not.toMatch(/the end of the (plan|handover)/);
  const whole = await lgtm('history', '1', '--whole');
  expect(whole).toContain('the end of the plan');
  expect(whole).toContain('the end of the handover');
  expect(whole).toContain('this is round 1 of 5');
  orca.says('LGTM: failed - no');
  await round();
  expect(await lgtm('history', '1', '--whole')).toContain('the end of the plan');
});

test('a worker that can not do it stops the loop and gives its reason', async () => {
  await start();
  await until('builder');
  orca.says('LGTM: failed - the list has no dates to sort by');
  await round();
  expect(why()).toBe("builder says that it can't be done. the list has no dates to sort by");
  expect(store.history(1).at(-1)!.what).toBe('Do stopped the loop in round 1 of 5');
});

test('a yes of code review counts only for what the checks saw', async () => {
  await start();
  await tries();
  await until('code-reviewer');
  version = 'v2';
  await reviewed(CLEAN);
  expect(roundsSeen()).toEqual(['1 review: Files changed after the checks']);

  steady = false;
  await tries();
  expect(roundsSeen()[1]).toBe('2 check: Files changed while the checks ran');
});

test('a decision of yours during code review needs its proof first', async () => {
  await start();
  await tries();
  await until('code-reviewer');
  await lgtm('decide', '1', 'Also by name');
  await reviewed(CLEAN);
  expect(roundsSeen()).toEqual(['1 review: 2. Also by name']);
});

test('the reviewer hears which tests are gone or skipped since the task began, and nobody else does', async () => {
  testChange = { gone: ['sorts by name'], skipped: ['filters twice'], added: 2 };
  await start();
  expect(await tries()).not.toContain('sorts by name');
  const told = await reviewed(CLEAN);
  expect(told).toContain('they are gone now or have another name:\n- sorts by name\n');
  expect(told).toContain('they are skipped now:\n- filters twice\n');
  expect(told).toContain('is a fault, unless a decision of the user asks for it');
});

test('changes that you ask for begin to count from one, and the old rounds stay', async () => {
  await start();
  await tries('sorts');
  await tries();
  await reviewed(CLEAN);
  store.record(1, { kind: 'changes-requested', why: 'Make it bigger' });
  const told = await tries('sorts');
  expect(told).toContain('this is round 1 of 5');
  expect(told).toContain('- Earlier, round 1. The worker said');
  expect(told).toContain('The user asked for changes:\nMake it bigger');
  expect(roundsSeen()).toEqual(['1 check: sorts', '1 check: sorts']);
  // The same test failed before your answer, which is no reason for advice now.
  expect(task().advice).toBeUndefined();
});

test('work that fails together with main comes back with a new count of rounds and needs a new yes', async () => {
  await start();
  await tries('sorts');
  await tries();
  await reviewed(CLEAN);
  testTogether = async () => ({ state: 'clash', into: 'main', files: ['list.ts'] });
  store.record(1, { kind: 'approved', parts: [], commit: 'c9' });
  await round();
  expect(task()).toMatchObject({ step: 'do', roundsBefore: 1 });
  const told = await tries();
  expect(told).toContain('this is round 1 of 5');
  expect(told).toContain('change the same lines in list.ts');
  await reviewed(CLEAN);
  expect(task().state.kind).toBe('your-turn');
});

test.each([
  ['automatic', '--loop auto'], ['0', 'from 1 to 20'], ['21', 'from 1 to 20'], ['two', 'from 1 to 20'],
])('--loop %s starts nothing', async (input, said) => {
  await expect(lgtm('start', 'One', '--loop', input)).rejects.toThrow(said);
  expect(store.openTasks()).toEqual([]);
});

test('a loop is not for Quick, and needs its worker', async () => {
  for (const rounds of ['3', 'auto']) await expect(lgtm('start', 'One', '--quick', '--loop', rounds)).rejects.toThrow('Use --quick or --loop, not both');
  hasBuilder = false;
  await expect(lgtm('start', 'One', '--loop', '3')).rejects.toThrow(/the agent builder does the work.*templates.agents.builder\.md to \.claude\/agents in your user folder/);
  // Its work is done by another agent already.
  expect(await lgtm('start', 'Sources', '--team', 'research', '--loop', '3')).toContain('in a loop of up to 3 rounds');
});

test('a team with rounds of its own starts nothing before the user agreed on the goal, and one task can leave the loop out', async () => {
  const { team, version: file } = readTeamFiles(home).find(({ id }) => id === 'build')!;
  saveTeam(home, 'build', file, { ...team!, loop: 6 });
  await expect(lgtm('start', 'One')).rejects.toThrow('Nothing started. The team Build works in rounds. Agree on the goal with the user first, and then start with --loop 6, or with --loop off for a normal task');
  expect(store.openTasks()).toEqual([]);
  expect(await lgtm('start', 'One', '--loop', '1')).toContain('It works in a loop of up to 1 round. The user looks');
  for (const [title, ...option] of [['Two', '--loop', 'off'], ['Three', '--quick'], ['Four', '--quick', '--loop', 'off']] as const) expect(await lgtm('start', title, ...option)).not.toContain('in a loop');
  await lgtm('start', 'Five', '--loop', '7');
  expect(store.openTasks().map(({ loop }) => loop.rounds)).toEqual([1, undefined, undefined, undefined, 7]);
});

const MILLION = 1_000_000;
/** The newest agent used this many weighted tokens. Output counts five times. */
function uses(weighted: number): void {
  saysIn(`chat of agent-${orca.agents().length}`, 'm', weighted);
}
const startAuto = (...more: string[]) => start('--loop', 'auto', ...more);
/** The worker of a round uses tokens and finishes, and these tests fail after it. */
async function triesWith(weighted: number, ...names: string[]): Promise<string> {
  await until('builder');
  uses(weighted);
  return tries(...names);
}
/** Each round is better than the one before, so that nothing but a limit can stop the loop. */
const fewer = (count: number) => Array.from({ length: count }, (_, i) => `test ${i}`);

test('on auto a loop reaches its goal after more rounds than a number may give, and says its round and its limit', async () => {
  const said = await startAuto();
  expect(said).toContain('It works in a loop on auto');
  expect(said).toContain('Its limit is 15 million weighted tokens. Over it, the task stops before its next step and asks the user.');
  const most = MOST_ROUNDS + 4;
  for (let left = most; left > 0; left--) expect(await tries(...fewer(left))).toContain(`and this is round ${most - left + 1}. The user looks when the goal is reached`);
  expect(await tries()).toContain(`this is round ${most + 1}.`);
  await reviewed(CLEAN);
  expect(task()).toMatchObject({ step: 'you', state: { kind: 'your-turn' }, loop: { rounds: 'auto' } });
  expect(task().rounds).toHaveLength(most);
  expect(task().advice).toBeUndefined();
  expect(store.history(1).map(({ what }) => what)).toContain('Check failed in round 24');
});

test('on auto a loop that always finds something else stops after its last safety, and says so only then', async () => {
  const said = await startAuto();
  for (let i = 1; i <= MOST_ON_AUTO; i++) {
    await tries();
    await reviewed(`LGTM: failed - fault ${i}`);
    if (i % 2 === 0 && i < MOST_ON_AUTO) expect(await advised()).toContain('tries its work round after round until its goal is reached');
  }
  expect(why()).toBe('lgtm stops a loop on auto after 30 rounds, and the goal is not reached. Failed last: Code review: fault 30');
  expect(said + store.history(1).slice(0, -1).map(({ what, why }) => what + why).join()).not.toContain('after 30 rounds');

  await lgtm('retry', '1');
  expect(await until('builder')).toContain('this is round 1.');
  // It plays 30 rounds, which takes a busy computer more than the usual 30 s.
}, 120_000);

test('on auto the same again after all the help stops the loop, and so does a worker that can not do it', async () => {
  await startAuto();
  await tries('sorts');
  await tries('sorts');
  await advised();
  await tries('sorts');
  await researched('**Facts:** nothing found');
  await tries('sorts');
  await proposed(...IDEAS);
  await tries('sorts');
  expect(why()).toContain('The same thing failed again after lgtm asked the adviser, the researcher and three agents for new ideas.');
  await lgtm('retry', '1');
  await until('builder');
  orca.says('LGTM: failed - the list has no dates');
  await round();
  expect(why()).toBe("builder says that it can't be done. the list has no dates");
});

test('a loop on auto stops when lgtm can not count its tokens any more, and asks before each step', async () => {
  writes = false;
  await startAuto();
  await tries(...fewer(9));
  await round();
  const over = { used: 0, limit: 15 * MILLION, uncounted: true };
  expect(task()).toMatchObject({ step: 'do', state: { kind: 'needs-you', over } });
  expect(why()).toBe("lgtm can't count the tokens of this task any more, so its limit of 15 million can't stop it");
  expect(working()).toEqual([]);
  expect(await lgtm('retry', '1')).toContain("One more step may start, although lgtm can't count the tokens.");
  await tries(...fewer(8));
  await round();
  expect(task()).toMatchObject({ step: 'do', state: { over } });
  // Another limit changes nothing about that.
  store.record(1, { kind: 'limit-set', limit: 20 * MILLION });
  await round();
  expect(task()).toMatchObject({ state: { over: { limit: 20 * MILLION, uncounted: true } } });
  writes = true;
  await lgtm('retry', '1');
  await tries(...fewer(7));
  expect(await until('builder')).toContain('this is round 4.');
});

test('agents that crash before their first word do not look like tokens that can not be counted', async () => {
  await startAuto();
  writes = false;
  for (let i = 0; i < 2; i++) {
    await until('builder');
    orca.becomes('gone');
    await round();
    later(RETRY_AFTER_MS + 1_000);
  }
  expect(why()).not.toContain('count');
  await lgtm('retry', '1');
  expect(await until('builder')).toContain('this is round 1.');
});

test('a loop with a number goes on without a count', async () => {
  writes = false;
  await start();
  await tries(...fewer(3));
  await tries(...fewer(2));
  expect(await until('builder')).toContain('this is round 3 of 5');
});

test('without any limit a loop on auto stops at the one that Settings suggests, in the middle of a round, and a yes to one more step lasts one step', async () => {
  await startAuto();
  await triesWith(9 * MILLION, 'sorts', 'filters');
  await triesWith(7 * MILLION);
  await round();
  expect(task()).toMatchObject({ step: 'review', state: { kind: 'needs-you', over: { used: 16 * MILLION, limit: 15 * MILLION } } });
  expect(working()).toEqual([]);
  expect(roundsSeen()).toEqual(['1 check: sorts, filters']);
  const history = await lgtm('history', '1');
  expect(history).toContain('\nRound 1. The worker said: it filters. Check failed: the test "sorts", the test "filters"\n1. Keep the filter: proven');

  await lgtm('retry', '1');
  await reviewed(FAULT);
  await round();
  expect(task()).toMatchObject({ step: 'do', state: { kind: 'needs-you', over: {} } });
  expect(roundsSeen()).toHaveLength(2);
  store.record(1, { kind: 'limit-set', limit: 20 * MILLION });
  expect(await until('builder')).toContain('this is round 3.');
});

test('the limit in Settings counts on auto, also when it changes, and turning it off brings back the suggested one', async () => {
  inSettings = 8 * MILLION;
  expect(await lgtm('limit')).toBe('A loop on auto stops and asks the user when it is over 8 million weighted tokens.');
  expect(await startAuto()).toContain('Its limit is 8 million weighted tokens.');
  await triesWith(9 * MILLION, 'sorts', 'filters');
  await round();
  expect(why()).toBe('The task used 9 million weighted tokens, and its limit is 8 million');
  inSettings = 8.5 * MILLION;
  await round();
  expect(why()).toContain('its limit is 8.5 million');
  inSettings = undefined;
  await round();
  await triesWith(7 * MILLION, 'sorts');
  await round();
  expect(task().state).toMatchObject({ kind: 'needs-you', over: { used: 16 * MILLION, limit: 15 * MILLION } });
  expect(await lgtm('limit')).toContain('15 million weighted tokens');
});

test('the limit that you set for a task on auto wins over the one in Settings, and can not be taken away', async () => {
  await startAuto();
  await triesWith(16 * MILLION, 'sorts', 'filters');
  await round();
  expect(() => store.record(1, { kind: 'limit-set', limit: null })).toThrow('that always has a limit of tokens');
  expect(task().state).toMatchObject({ kind: 'needs-you', over: {} });
  store.record(1, { kind: 'limit-set', limit: 18 * MILLION });
  for (const settings of [undefined, MILLION]) {
    inSettings = settings;
    expect(tokens.of(1)!.limit).toBe(18 * MILLION);
  }
  await triesWith(3 * MILLION, 'sorts');
  await round();
  expect(task().state).toMatchObject({ kind: 'needs-you', over: { used: 19 * MILLION, limit: 18 * MILLION } });
});

test('what the adviser used counts, so the next round does not start over the limit, and the advice stays', async () => {
  await startAuto();
  await triesWith(7 * MILLION, 'sorts');
  await triesWith(7 * MILLION, 'sorts');
  await until('adviser');
  uses(2 * MILLION);
  await advised();
  await round();
  expect(task()).toMatchObject({ step: 'do', state: { kind: 'needs-you', over: { used: 16 * MILLION, limit: 15 * MILLION } }, rounds: [{}, { help: given(ADVICE) }] });
  expect(tokens.of(1)!.rows).toContainEqual(expect.objectContaining({ who: 'adviser', used: 2 * MILLION }));
  store.record(1, { kind: 'limit-set', limit: 30 * MILLION });
  expect(await until('builder')).toContain('clear it first');
});

test('over the limit nobody asks the adviser either', async () => {
  await startAuto();
  await triesWith(7 * MILLION, 'sorts');
  await triesWith(9 * MILLION, 'sorts');
  await round();
  expect(orca.agents().map(({ role }) => role)).not.toContain('adviser');
  expect(task()).toMatchObject({ step: 'do', state: { kind: 'needs-you', over: { used: 16 * MILLION } } });
});

test('the agents of a brainstorm count for the limit, and the next of them does not start over it', async () => {
  agentsAtOnce = 1;
  await startAuto();
  await triesAfter(advised, researched);
  for (let i = 0; i < 8 && !thinking().length; i++) await round();
  uses(16 * MILLION);
  await proposed(IDEAS[0]!);
  await round();
  expect(orca.agents().filter(({ title }) => title.includes('proposal'))).toHaveLength(1);
  expect(tokens.of(1)!.rows).toContainEqual(expect.objectContaining({ who: 'adviser', step: 'help:brainstorm', used: 16 * MILLION }));
  const none = { none: 'The task is over its limit of tokens, so lgtm did not ask the tech-lead', unasked: true };
  expect(helpOfRounds().at(-1)!.answers).toEqual([{ text: IDEAS[0] }, none, none]);
  await round();
  expect(task().state).toMatchObject({ kind: 'needs-you', over: { used: 16 * MILLION } });
  store.record(1, { kind: 'limit-set', limit: 30 * MILLION });
  expect(await until('builder')).toContain('This proposal came after the last round.');
});

test('help that never began because of the limit is asked at the next failure', async () => {
  await startAuto();
  await triesWith(7 * MILLION, 'sorts');
  await triesWith(9 * MILLION, 'sorts');
  await round();
  await round();
  store.record(1, { kind: 'limit-set', limit: 30 * MILLION });
  await tries('sorts');
  await advised();
  expect(helpOfRounds().slice(1)).toMatchObject([{ rung: 'adviser', answers: [{ unasked: true }] }, given(ADVICE)]);
});

test('a loop with a number still has no limit of its own', async () => {
  expect(await start()).not.toContain('weighted tokens');
  await triesWith(90 * MILLION, 'sorts', 'filters');
  expect(await until('builder')).toContain('this is round 2 of 5');
  await tokens.round();
  expect(tokens.of(1)).toMatchObject({ used: 90 * MILLION, limit: null });
  expect(store.record(1, { kind: 'limit-set', limit: null }).tokenLimit).toBeNull();
});

test('a team on auto starts nothing before the user agreed on the goal and knows the limit', async () => {
  const { team, version: file } = readTeamFiles(home).find(({ id }) => id === 'build')!;
  saveTeam(home, 'build', file, { ...team!, loop: 'auto' });
  await expect(lgtm('start', 'One')).rejects.toThrow('tell them the limit that lgtm limit prints. Then start with --loop auto, or with --loop off for a normal task');
  expect(store.openTasks()).toEqual([]);
  await lgtm('start', 'One', '--loop', 'auto');
  expect(task().loop.rounds).toBe('auto');
});

test('a failure without anything to look up goes from the adviser to the brainstorm, and the page says why', async () => {
  output = 'expected 1, got 2';
  await start('--loop', '9');
  await triesAfter(advised);
  await proposed(...IDEAS);
  expect(task().rounds!.at(-1)).toMatchObject({ help: { rung: 'brainstorm' }, noFacts: true });
  await tries('sorts');
  expect(why()).toBe('The same thing failed again after lgtm asked the adviser and three agents for new ideas. lgtm did not ask researcher, because there is nothing to look up in this failure. Failed last: the test "sorts"');
  expect(orca.agents().map(({ role }) => role)).not.toContain('researcher');
});

test('a criterion that stays not met is nothing to look up', async () => {
  await start('--loop', '9', '--decision', NEXT_STEP);
  for (const help of [async () => {}, async () => {}, advised]) {
    await help();
    await tries();
    await judged('NOT MET: 2 | src/customers.ts:12 says nothing to Jane');
  }
  await round();
  expect(thinking()).not.toHaveLength(0);
  expect(orca.agents().map(({ role }) => role)).not.toContain('researcher');
});

const NEXT_STEP = 'judge | The error says what to do next';
const SAYS_MET = 'MET: 2 | errors.ts:12 names the button';
/** The judge gives this answer. The code reviewer has the same role and another brief. */
async function judged(answer: string): Promise<string> {
  const told = await until('code-reviewer');
  expect(task().step).toBe('lgtm:judge');
  orca.says(answer);
  await round();
  return told;
}

test('a decision that no test can show is judged by a fresh agent after the checks, and it never hears what the worker said', async () => {
  const said = await start('--decision', NEXT_STEP, '--decision', 'judge, under 2 | Also on the phone');
  expect(said).toContain('Check, Judge (');
  const worker = await tries();
  expect(worker).toContain('2. The error says what to do next (an agent judges it)');
  expect(worker).toContain('except one that only the user can judge, one that a fresh agent judges after the checks: 2, 3.');
  expect(worker).toContain('a fresh agent finds each criterion met that no test can show, and code review finds no fault');
  const told = await judged(`${SAYS_MET}\nMET: 3 | the picture of /list on a phone\nOne more idea: a shorter title.`);
  expect(told).toContain('2. The error says what to do next\n3. Also on the phone\n   It follows from: The error says what to do next\n');
  expect(told).toContain('The check Tests passed, with 3 tests that passed. Command: npm test');
  expect(told).toContain('the test "keeps the filter": passed');
  expect(told).toContain('git diff c');
  for (const own of ['it filters', 'LGTM:', 'Nothing was rejected', '1. Keep the filter']) expect(told).not.toContain(own);
  expect(task()).toMatchObject({ step: 'review', judged: { version: 'v1', rulings: [{ decision: 'd2', verdict: 'met', says: 'errors.ts:12 names the button' }, { decision: 'd3', verdict: 'met' }] } });
  expect(await lgtm('history', '1')).toContain('2. The error says what to do next (an agent judges it): met (an agent says: errors.ts:12 names the button)');
  const reviewer = await reviewed(CLEAN);
  expect(reviewer).not.toBe(told);
  expect(task()).toMatchObject({ step: 'you', state: { kind: 'your-turn' } });
  expect(task().rounds).toBeUndefined();
  expect(orca.agents().filter(({ role }) => role === 'code-reviewer')).toHaveLength(2);
});

test('a criterion that is not met fails the round by its number and name, and the same one again asks the adviser', async () => {
  await start('--decision', NEXT_STEP);
  await tries();
  await judged('NOT MET: 2 | it only says "failed"');
  expect(task()).toMatchObject({ step: 'do', rounds: [{ step: 'lgtm:judge', failed: [{ kind: 'criterion', name: '2. The error says what to do next', says: 'Not met. it only says "failed"' }] }] });
  expect(await tries()).toContain('Judge failed: criterion 2. The error says what to do next: Not met. it only says "failed"');
  // Other words about the same criterion are the same failure.
  await judged('CANNOT TELL: 2 | the page needs a login');
  await advised();
  await tries();
  await judged(SAYS_MET);
  await reviewed(CLEAN);
  expect(task().state.kind).toBe('your-turn');
  expect(roundsSeen()).toEqual(['1 lgtm:judge: 2. The error says what to do next', '2 lgtm:judge: 2. The error says what to do next']);
});

test('the judge does not run while a check fails or another decision has no proof', async () => {
  await start('--decision', NEXT_STEP, '--decision', 'Sort by name');
  await tries('sorts');
  await tries();
  expect(roundsSeen()).toEqual(['1 check: sorts, 3. Sort by name', '2 check: 3. Sort by name']);
  expect(orca.agents().map(({ role }) => role)).not.toContain('code-reviewer');
});

test.each([
  ['"passed" without a line', 'LGTM: passed - all is fine', 'There is no line about criterion 2: The error says what to do next'],
  ['met without what shows it', 'MET: 2 |', 'The line about criterion 2 does not say what shows it'],
  ['a wrong number', 'MET: 9 | errors.ts:12\nCANNOT TELL: 1 | x', 'There is no line about criterion 2'],
])('wrong lines are asked for once more: %s', async (_name, wrong, asked) => {
  await start('--decision', NEXT_STEP);
  await tries();
  await until('code-reviewer');
  const agent = orca.newest();
  orca.says(wrong);
  await round();
  expect(agent.told[1]).toContain(asked);
  expect(agent.told[1]).toContain('NOT MET: 2 | what is missing');
  orca.says(SAYS_MET);
  await round();
  expect(task().step).toBe('review');
});

test('a criterion without a good line counts as not met after that, and an agent that wrote no line at all gets a fresh one first', async () => {
  await start('--decision', NEXT_STEP, '--decision', 'judge | The names fit');
  await tries();
  for (let i = 0; i < 2; i++) await judged(SAYS_MET);
  expect(roundsSeen()).toEqual(['1 lgtm:judge: 3. The names fit']);
  await tries();
  for (let i = 0; i < 2; i++) await judged('API Error: 529');
  expect(task()).toMatchObject({ step: 'lgtm:judge', state: { kind: 'paused' } });
  later(RETRY_AFTER_MS + 1_000);
  for (let i = 0; i < 2; i++) await judged('I am not sure.');
  expect(task().rounds![1]).toMatchObject({ step: 'lgtm:judge', failed: [{ name: '2. The error says what to do next', says: 'The agent could not tell. The agent wrote no line about it' }, {}] });
});

test('a verdict holds only for the files that the judge saw', async () => {
  await start('--decision', NEXT_STEP);
  await tries();
  await until('code-reviewer');
  version = 'v2';
  await judged(SAYS_MET);
  expect(roundsSeen()).toEqual(['1 lgtm:judge: Files changed after the checks']);
  expect(task().judged!.version).not.toBe('v2');
});

test.each<[string, () => Promise<void>]>([
  ['changed before it began and changed back', async () => { version = 'v2'; await until('code-reviewer'); version = 'v1'; }],
  ['changed while it looked and changed back', async () => {
    await until('code-reviewer');
    version = 'v2';
    for (let i = 0; i < 2; i++) {
      later(60_000);
      await round();
    }
    version = 'v1';
    connect();
  }],
])('a verdict about files that %s does not reach the goal', async (_name, looks) => {
  await start('--decision', NEXT_STEP);
  await tries();
  await looks();
  await judged(SAYS_MET);
  expect(roundsSeen()).toEqual(['1 lgtm:judge: Files changed before or while the agent judged']);
  await tries();
  await judged(SAYS_MET);
  await reviewed(CLEAN);
  expect(task().state.kind).toBe('your-turn');
});

test('a file that a tool writes for a moment while the judge looks costs no round', async () => {
  await start('--decision', NEXT_STEP);
  await tries();
  await until('code-reviewer');
  for (const now of ['v2', 'v1', 'v3', 'v1']) {
    version = now;
    later(60_000);
    await round();
  }
  await judged(SAYS_MET);
  await reviewed(CLEAN);
  expect(task().state.kind).toBe('your-turn');
  expect(roundsSeen()).toEqual([]);
});

test('a verdict is gone when somebody else was to judge the decision meanwhile', async () => {
  await start('--decision', NEXT_STEP);
  await tries();
  await judged(SAYS_MET);
  await until('code-reviewer');
  await lgtm('decide', '1', NEXT_STEP.replace('judge', 'mine'));
  await lgtm('decide', '1', NEXT_STEP);
  await reviewed(CLEAN);
  expect(task().rounds).toMatchObject([{ step: 'review', failed: [{ kind: 'criterion', says: 'No agent judged it yet' }] }]);
});

test('when the last criterion goes away while the judge works, no later round has a judge', async () => {
  await start('--decision', NEXT_STEP);
  await tries();
  await until('code-reviewer');
  await lgtm('decide', '1', NEXT_STEP.replace('judge', 'mine'));
  await judged('Nothing to say');
  expect(task().step).toBe('review');
  expect(task().loop.steps.map(({ id }) => id)).not.toContain('lgtm:judge');
  await reviewed(FAULT);
  await tries();
  expect(await until('code-reviewer')).not.toContain('You judge whether');
  expect(task().step).toBe('review');
});

test('a judge that did not begin yet does not start when the last criterion goes away', async () => {
  await start('--decision', NEXT_STEP);
  await until('builder');
  orca.says(WORKED);
  await round();
  while (task().step !== 'lgtm:judge') await round();
  expect(task().state.kind).toBe('ready');
  await lgtm('decide', '1', NEXT_STEP.replace('judge', 'mine'));
  expect(await until('code-reviewer')).not.toContain('You judge whether');
  expect(task().step).toBe('review');
});

test('a judge that only waits for a command is not done before all of its lines are there', async () => {
  await start('--decision', NEXT_STEP, '--decision', 'judge | The names fit');
  await tries();
  await until('code-reviewer');
  orca.rests(SAYS_MET);
  await round();
  expect(task()).toMatchObject({ step: 'lgtm:judge', state: { kind: 'running' } });
  orca.rests(`${SAYS_MET}\nNOT MET: 3 | names.ts:4`);
  await round();
  expect(roundsSeen()).toEqual(['1 lgtm:judge: 3. The names fit']);
});

test('a decision for the judge can come while the loop runs, also during code review', async () => {
  await start();
  await tries();
  await until('code-reviewer');
  expect(task().step).toBe('review');
  await lgtm('decide', '1', NEXT_STEP);
  expect(task().loop.steps.map(({ id }) => id)).toContain('lgtm:judge');
  await reviewed(CLEAN);
  expect(task().rounds).toMatchObject([{ step: 'review', failed: [{ kind: 'criterion', says: 'No agent judged it yet' }] }]);
  await tries();
  await judged(SAYS_MET);
  await reviewed(CLEAN);
  expect(task().state.kind).toBe('your-turn');
  expect(store.history(1).map(({ what }) => what)).toContain('You decided, and an agent judges it: The error says what to do next');
});

test('only the user can hand a decision to the judge, and only in a loop with its agent', async () => {
  await expect(lgtm('start', 'One', '--decision', NEXT_STEP)).rejects.toThrow('Nothing started. Only a loop has an agent that judges.');
  await expect(lgtm('start', 'One', '--quick', '--decision', NEXT_STEP)).rejects.toThrow('Only a loop has an agent that judges');
  await expect(lgtm('start', 'One', '--loop', '3', '--decision', 'mine, judge | x')).rejects.toThrow('"mine" or "judge" and not both');
  absent = ['code-reviewer'];
  await expect(lgtm('start', 'One', '--loop', '3', '--decision', NEXT_STEP)).rejects.toThrow(/The agent code-reviewer judges.*templates.agents.code-reviewer\.md to \.claude\/agents/);
  expect(store.openTasks()).toEqual([]);
  await start();
  await expect(lgtm('decide', '1', NEXT_STEP)).rejects.toThrow('Nothing was saved. The agent code-reviewer judges');
  absent = [];
  await until('builder');
  const agent = orca.opens('agent-terminal', `chat of agent-${orca.agents().length}`);
  const main = orca.pidIn;
  orca.pidIn = () => agent;
  await expect(lgtm('decide', '1', NEXT_STEP)).rejects.toThrow('only the user can say what needs no proof or who judges it');
  orca.pidIn = main;
  await lgtm('start', 'Two');
  await expect(lgtm('decide', '2', NEXT_STEP)).rejects.toThrow('Task 2 works in no loop');
  expect(store.task(2).loop.steps.map(({ id }) => id)).not.toContain('lgtm:judge');
});

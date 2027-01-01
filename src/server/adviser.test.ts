import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { FIRST_MODELS } from '../core/models.ts';
import type { Evidence } from '../core/proof.ts';
import type { Limits } from '../core/schedule.ts';
import { RETRY_AFTER_MS } from '../core/task.ts';
import { fakeHost } from '../host/fake.ts';
import { addReadyMadeTeams } from '../store/files.ts';
import { openStore, type Store } from '../store/store.ts';
import { createAdviser } from './adviser.ts';
import { createCommands } from './commands.ts';
import { createDriver } from './driver.ts';
import { fakeSwarmFolders } from './fake-swarm.ts';
import { createFacts } from './facts.ts';
import { createPost } from './post.ts';
import { createKnowledge } from './knowledge.ts';
import { createModels } from './models.ts';
import { agentsInUse } from './sessions.ts';

let home: string;
let wiki: string;
/** What the settings say. A test can take it out while the adviser works. */
let wikiNow: string | null;
let store: Store;
let orca: ReturnType<typeof fakeHost>;
let adviser: ReturnType<typeof createAdviser>;
let driver: ReturnType<typeof createDriver>;
let lgtm: (...args: string[]) => Promise<string>;
let testsPass: boolean;
let lessonsAfter: number | null;
let agentsAtOnce: number;
/** What a task used too much. */
let over: { used: number; limit: number } | null;

const INDEX = `# Wiki index

## Topics

- [[screenshots]]: an overloaded computer makes screenshot tests fail by chance.
- [[missing-page]]: screenshot tests and the overloaded computer, but the file is gone.
- [[invoices]]: how the accountant wants them.

## Decisions

- [[old-screenshots]] (superseded): screenshot tests on every overloaded computer.

## Sources

- [[screenshot-report]]: screenshot tests on an overloaded computer, one session.
`;

function connect() {
  const limits: Limits = { agentsAtOnce, openTasksPerProject: () => 5, otherAgents: () => {
    const run = store.lessons.learning();
    return run?.kind === 'running' && run.agent ? 1 : 0;
  } };
  store = openStore(join(home, 'lgtm.db'), { limits, secretsOf: () => ['s3cret'] });
  const knowledge = createKnowledge({ store, wiki: () => wikiNow, projects: () => ({}), proofFolder: () => '' });
  adviser = createAdviser({ store, tokens: { over: async () => over }, host: orca.host, limits, knowledge, wiki: () => wikiNow, lessonsAfter: () => lessonsAfter, factsOf: createFacts(() => ({ name: 'Shop', folder: 'C:/shop' })), folderOf: () => 'C:/shop' });
  const check = async (_: unknown, run: number): Promise<Evidence> => ({
    run, at: 0, version: 'v1', steady: true, shows: [],
    checks: [{ name: 'Tests', command: 'npm test', ok: testsPass, seconds: 1, log: '', end: testsPass ? '' : 'expected 1, got 2' }],
  });
  const post = createPost({ store, runs: orca.runs });
  const models = createModels({ task: store.task, list: () => FIRST_MODELS, inFile: () => null, newestCommit: async () => null, foundIn: async () => [] });
  driver = createDriver({ swarm: fakeSwarmFolders(), store, host: orca.host, post, chats: orca.chats, limits, letIn: async () => {}, makePlace: async () => {}, check, versionOf: async () => 'v1', commitOf: async () => 'c1', baseOf: async (_, base) => base, origin: { look: async () => ({ state: 'merged' }), mergeThere: async () => ({ state: 'merged' }), follow: async () => '', leave: async () => {} }, testTogether: async () => ({ state: 'nothing', into: 'main' }), merge: async () => ({ state: 'merged', into: 'main' }), knownFor: knowledge.for, testsOf: async () => null, leftOut: async () => [], proofOf: () => 'C:/proof', factsOf: createFacts(() => ({ name: 'Shop', folder: 'C:/shop' })), isInstalled: () => true, models, tokens: { over: async () => null, limitOf: () => null } });
  const command = createCommands({
    home, store, post, limits, stopWork: driver.stop, versionOf: async () => 'v1', leftOut: async () => [], removeCopy: async () => {},
    startFrom: async () => ({ into: 'main', main: 'main', leaves: [], numbered: 0 }), targetOf: async () => 'main',
    findProject: async () => ({ id: 'shop', project: { name: 'Shop', folder: 'C:/shop', team: 'build', checks: [], env_files: 'leave' as const, merge: 'hand' as const, pull_request: { then: 'you' as const, how: 'merge' as const }, open_tasks_per_project: 3, silent_minutes: 10 }, isNew: false }),
    choosePlace: async () => ({ kind: 'normal', folder: 'C:/shop' }),
    knownFor: knowledge.for, askAdviser: adviser.ask, isInstalled: () => true, readTasks: adviser.readTasks, models, tokens: { limitOf: () => null },
  });
  // Every start needs a handover, and only its own tests are about that.
  lgtm = (...args) => command({ args: args[0] === 'start' ? [...args, '--handover', 'Nothing was rejected'] : args, cwd: 'C:/shop', terminal: 'main-1', claude: orca.pidIn('main-1') });
}

const files = () => readdirSync(wiki, { recursive: true, encoding: 'utf8' }).sort().map((file) => (file.endsWith('.md') ? readFileSync(join(wiki, file), 'utf8') : file));

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-adviser-'));
  wiki = join(home, 'vault', 'wiki');
  wikiNow = wiki;
  for (const page of ['topics/screenshots', 'topics/invoices', 'decisions/old-screenshots', 'sources/screenshot-report']) {
    mkdirSync(join(wiki, page.split('/')[0]!), { recursive: true });
    writeFileSync(join(wiki, `${page}.md`), page);
  }
  writeFileSync(join(wiki, 'index.md'), INDEX);
  addReadyMadeTeams(home);
  orca = fakeHost();
  orca.opens('main-1');
  testsPass = false;
  lessonsAfter = null;
  agentsAtOnce = 2;
  over = null;
  connect();
});
afterEach(() => {
  store.close();
  vi.useRealTimers();
});

/** Takes a task through Plan and then two times through Do and Check. */
async function fail(id: number, title = 'Filter the list', ...more: string[]) {
  await lgtm('start', title, '--decision', 'Keep the filter in the link', ...more);
  if (!more.includes('--quick')) {
    await driver.round();
    await driver.round();
    orca.says('PART: low | Filter\nLGTM: passed - ok');
    await driver.round();
  }
  await work(id);
  await work(id);
}
async function work(id: number) {
  await driver.round();
  const { state } = store.task(id);
  await lgtm('done', String(id), '--run', String(state.kind === 'running' && state.run), '--why', 'done', '--not-done', 'nothing', '--proof', 'it runs');
  await driver.round();
}
/** Ends a task that failed twice, by a third try that works. */
async function endWell(id: number) {
  testsPass = true;
  await lgtm('retry', String(id));
  await work(id);
  store.record(id, { kind: 'approved', parts: store.task(id).parts.map((part) => part.id) });
  if (store.task(id).state.kind !== 'done') {
    await driver.round();
    await driver.round();
    orca.says('LGTM: passed - clean');
    await driver.round();
  }
  testsPass = false;
  expect(store.task(id).state.kind).toBe('done');
}
const lineOf = (id: number, what: string) => store.lessons.withLines(store.task(id)).lines.find((line) => line.what.startsWith(what))!.id;
/** Task 1 teaches two lessons about counting rows. */
async function teach() {
  testsPass = true;
  await lgtm('start', 'Easy', '--quick');
  store.lessons.learned([store.task(1)], { lessons: [
    { kind: 'avoid', text: 'Count rows before the filter runs', cause: null, task: 1, line: null },
    { kind: 'keep', text: 'Count rows with a query', cause: null, task: 1, line: null },
  ], changes: [] });
}
/** Every row that says which step received which lesson. */
function received() {
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  const rows = db.prepare('SELECT task_id AS task, run, step, lesson_id AS lesson FROM lessons_given ORDER BY task_id, run, lesson_id').all().map((row) => ({ ...row }));
  db.close();
  return rows;
}
const running = () => orca.agents().filter(({ closed }) => !closed);
const adviceOf = (id: number) => store.task(id).advice;

test('two failed tries ask the adviser once, and the task stays stopped', async () => {
  await fail(1);
  expect(store.task(1)).toMatchObject({ state: { kind: 'needs-you' }, advice: { kind: 'asked' } });
  await adviser.round();
  await adviser.round();
  const { role, told } = orca.newest();
  expect(role).toBe('adviser');
  expect(told[0]).toContain('stopped at the step "Check"');
  expect(told[0]).toContain('expected 1, got 2');
  expect(told[0]).toContain('Keep the filter in the link');

  orca.says('**Advice:** change course. The key is s3cret.');
  await adviser.round();
  expect(adviceOf(1)).toEqual({ kind: 'given', text: '**Advice:** change course. The key is [hidden].', late: false });
  expect(store.task(1).state.kind).toBe('needs-you');
  expect(running()).toEqual([]);
  await adviser.round();
  expect(orca.agents().filter((agent) => agent.role === 'adviser')).toHaveLength(1);

  await lgtm('retry', '1', '--why', 'Do what the adviser says: change course');
  expect(adviceOf(1)).toBeUndefined();
  await driver.round();
  expect(await lgtm('history', '1')).toContain('The user said about this new try:\nDo what the adviser says: change course');
});

test('over the limit of tokens nobody asks the adviser, until you do', async () => {
  over = { used: 16_000_000, limit: 15_000_000 };
  await fail(1);
  await adviser.round();
  await adviser.round();
  const advisers = () => orca.agents().filter(({ role }) => role === 'adviser');
  expect(advisers()).toEqual([]);
  expect(store.task(1)).toMatchObject({ state: { kind: 'needs-you' }, advice: { kind: 'none', why: 'The task is over its limit of tokens, so lgtm did not ask the adviser' } });

  await lgtm('advice', '1');
  await adviser.round();
  expect(advisers()).toHaveLength(1);
});

test('an adviser that already works is not cut off by the limit', async () => {
  await fail(1);
  await adviser.round();
  over = { used: 16_000_000, limit: 15_000_000 };
  await adviser.round();
  orca.says('**Advice:** change course.');
  await adviser.round();
  expect(adviceOf(1)).toMatchObject({ kind: 'given' });
});

test('nobody is asked in Quick, after one failed try, or when a program around the work failed', async () => {
  await fail(1, 'Small thing', '--quick');
  expect(store.task(1).state.kind).toBe('needs-you');
  expect(adviceOf(1)).toBeUndefined();

  await lgtm('start', 'Other');
  orca.breaks('Orca does not answer');
  await driver.round();
  vi.useFakeTimers({ now: Date.now() + RETRY_AFTER_MS, toFake: ['Date'] });
  await driver.round();
  vi.useRealTimers();
  expect(store.task(2)).toMatchObject({ state: { kind: 'needs-you', why: 'Orca does not answer' }, fails: {} });
  expect(adviceOf(2)).toBeUndefined();

  orca.breaks(null);
  expect(await lgtm('advice', '2')).toContain('Asked.');
  expect(await lgtm('advice', '2')).toContain('already');
  expect(adviceOf(2)).toMatchObject({ kind: 'asked', ask: 1 });
});

test('an adviser whose conversation is full again at once gave no advice', async () => {
  await fail(1);
  await adviser.round();
  await adviser.round();
  orca.says('Autocompact is thrashing: the context refilled to the limit');
  await adviser.round();
  expect(adviceOf(1)).toEqual({ kind: 'none', why: expect.stringContaining('full again right after it compacted') });
  expect(running()).toEqual([]);
});

test('a late answer says so, and after 15 minutes the adviser is stopped', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  await fail(1);
  await adviser.round();
  await adviser.round();
  vi.setSystemTime(Date.now() + 3 * 60_000);
  orca.says('**Advice:** go ahead.');
  await adviser.round();
  expect(adviceOf(1)).toMatchObject({ kind: 'given', late: true });

  await lgtm('advice', '1');
  await adviser.round();
  vi.setSystemTime(Date.now() + 16 * 60_000);
  await adviser.round();
  expect(adviceOf(1)).toEqual({ kind: 'none', why: 'No answer in 15 minutes' });
  expect(running()).toEqual([]);
});

test('an adviser that leaves a command running still gives its answer, and a note that it waits is none', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  await fail(1);
  await adviser.round();
  await adviser.round();
  orca.rests('I wait for the tests.');
  await adviser.round();
  expect(adviceOf(1)?.kind).toBe('asked');
  orca.rests('**Advice:** change course.');
  await adviser.round();
  expect(adviceOf(1)).toMatchObject({ kind: 'given', text: '**Advice:** change course.' });
  expect(running()).toEqual([]);

  // When the time is up, the last thing it said is better than nothing.
  await lgtm('advice', '1');
  await adviser.round();
  orca.rests('Change course. I still wait for the tests.');
  await adviser.round();
  expect(adviceOf(1)?.kind).toBe('asked');
  vi.setSystemTime(Date.now() + 16 * 60_000);
  await adviser.round();
  expect(adviceOf(1)).toMatchObject({ kind: 'given', text: 'Change course. I still wait for the tests.', late: true });
  expect(running()).toEqual([]);
});

test('the adviser that reads ended tasks can leave a command running too', async () => {
  await fail(1);
  await endWell(1);
  wikiNow = null;
  await lgtm('learn');
  await adviser.round();
  orca.rests('I look up the lines.');
  await adviser.round();
  expect(store.lessons.learning()).toMatchObject({ kind: 'running' });
  orca.rests(`LGTM: passed - one lesson\nKEEP: 1 | ${lineOf(1, 'Check failed')} | Write the test first | it found the mistake`);
  await adviser.round();
  expect(store.lessons.all()).toMatchObject([{ text: 'Write the test first' }]);
  expect(running()).toEqual([]);
});

test('an adviser that nobody waits for any more is stopped, also after a restart of lgtm', async () => {
  await fail(1);
  await adviser.round();
  await adviser.round();
  store.close();
  connect();
  await adviser.round();
  await lgtm('abandon', '1', '--why', 'not needed');
  await adviser.round();
  expect(running()).toEqual([]);
});

test('an agent of a step, an advice or a reading is in use until that is over, also after a restart of lgtm', async () => {
  const used = () => {
    store.close();
    connect();
    return agentsInUse(store).map(({ id }) => id);
  };
  agentsAtOnce = 3;
  await fail(1);
  await adviser.round();
  await lgtm('start', 'Other');
  await driver.round();
  expect(used()).toEqual(['agent-2', 'agent-3']);
  await lgtm('abandon', '1', '--why', 'not needed');
  expect(used()).toEqual(['agent-3']);
  adviser.readTasks();
  await adviser.round();
  expect(used()).toEqual(['agent-3', 'agent-4']);
  orca.says('LGTM: passed - nothing to learn');
  wikiNow = null;
  await adviser.round();
  expect(used()).toEqual(['agent-3']);
});

test('the adviser counts as one of the agents at work', async () => {
  agentsAtOnce = 1;
  store.close();
  connect();
  await fail(1);
  await adviser.round();
  await lgtm('start', 'Other');
  await driver.round();
  expect(running().map(({ role }) => role)).toEqual(['adviser']);
  await adviser.round();
  orca.says('**Advice:** go ahead.');
  await adviser.round();
  await driver.round();
  expect(running().map(({ role }) => role)).toEqual(['tech-lead']);
});

test('ended tasks become lessons that the next task gets, and only the adviser writes to the wiki', async () => {
  const before = files();
  await fail(1);
  await endWell(1);
  const failed = lineOf(1, 'Check failed');
  expect(await lgtm('learn')).toContain('one ended task');
  await adviser.round();
  await adviser.round();
  expect(orca.newest()).toMatchObject({ role: 'adviser', folder: join(home, 'vault') });
  expect(orca.newest().told[0]).toContain(`${failed}. Check failed, try 1 of 2`);
  expect(await lgtm('history', '1', '--line', String(failed))).toContain('expected 1, got 2');

  orca.says(`LGTM: passed - two lessons\nAVOID: 1 | ${failed} | Trust a count without a test | the test counted one too many\nKEEP: 1 | 9999 | Write the test first | it found the mistake`);
  await adviser.round();
  expect(orca.newest().told[1]).toContain('names line 9999');
  expect(store.lessons.all()).toEqual([]);

  orca.says(`LGTM: passed - two lessons\nAVOID: 1 | ${failed} | Trust a count without a test | the test counted one too many\nKEEP: 1 | 9999 | Write the test first | it found the mistake`);
  await adviser.round();
  expect(store.lessons.all()).toMatchObject([
    { kind: 'keep', text: 'Write the test first', cause: null, line: null, task: 1 },
    { kind: 'avoid', cause: 'the test counted one too many', line: failed, task: 1 },
  ]);
  expect(adviser.lessons()).toMatchObject({ now: { kind: 'writing' }, untold: 2, waiting: [] });
  await adviser.round();
  expect(orca.newest().told[2]).toContain('L1, shop: Avoid: Trust a count without a test');
  expect(orca.newest().told[2]).toContain('Task 1 in shop: Keep the filter in the link');
  orca.says('LGTM: passed - saved');
  await adviser.round();
  expect(adviser.lessons()).toMatchObject({ now: { kind: 'idle' }, untold: 0 });
  expect(running()).toEqual([]);
  expect(files()).toEqual(before);

  expect(await lgtm('start', 'Count the rows with a test')).toContain('Avoid: Trust a count without a test Why: the test counted one too many (task 1)');
  await driver.round();
  await driver.round();
  expect(orca.newest().told[0]).toContain('Lessons from earlier tasks:');

  adviser.choose(1, 'rejected');
  expect(await lgtm('start', 'Count the pages with a test')).not.toContain('Trust a count');
  await lgtm('learn');
  await adviser.round();
  await adviser.round();
  expect(orca.newest().told[0]).toMatch(/Take out, because the user rejected it:\n- L1/);
});

test('a lesson that does not match the task is not given, also in the same project', async () => {
  testsPass = true;
  await lgtm('start', 'Easy', '--quick');
  store.lessons.learned([store.task(1)], { lessons: [{ kind: 'avoid', text: 'Count rows before the filter runs', cause: null, task: 1, line: null }], changes: [] });
  expect(await lgtm('start', 'Rename a button')).not.toContain('Lessons from earlier tasks');
  expect(await lgtm('start', 'Count the rows on the page')).toContain('Avoid: Count rows before the filter runs');
});

test('the words that lgtm puts around a lesson do not make it match a task', async () => {
  testsPass = true;
  await lgtm('start', 'Easy', '--quick');
  store.lessons.learned([store.task(1)], { lessons: [
    { kind: 'keep', text: 'Write the price test first', cause: 'it found the mistake', task: 1, line: null },
    { kind: 'avoid', text: 'Count rows before the filter runs', cause: null, task: 1, line: null },
  ], changes: [] });
  expect(await lgtm('start', 'Keep the task list open, avoid a jump, and say why')).not.toContain('Lessons from earlier tasks');
  expect(await lgtm('start', 'Find the mistake in the price')).toContain('Keep: Write the price test first Why: it found the mistake (task 1)');
});

test('lgtm keeps which lessons the step of an agent received, and none for a task that got none', async () => {
  await teach();
  await lgtm('start', 'Count the rows on the page');
  expect(received()).toEqual([]);
  await driver.round();
  expect(orca.newest().told[0]).toContain('Count rows with a query');
  expect(received()).toEqual([{ task: 2, run: 1, step: 'plan', lesson: 1 }, { task: 2, run: 1, step: 'plan', lesson: 2 }]);
  await lgtm('start', 'Rename a button');
  await driver.round();
  await driver.round();
  expect(orca.newest().told[0]).toContain('Rename a button');
  expect(received()).toHaveLength(2);
});

test('the Lessons page gets the counts of each lesson, and nothing for a lesson that no task got', async () => {
  await teach();
  const counts = () => adviser.lessons().lessons.map(({ id, given }) => ({ id, given }));
  expect(counts()).toEqual([{ id: 2, given: null }, { id: 1, given: null }]);
  const [query] = store.lessons.all();
  for (const [id, title] of [[2, 'One'], [3, 'Other']] as const) {
    await lgtm('start', title, '--quick');
    store.record(id, { kind: 'started' });
    store.lessons.given({ task: id, run: 1, step: 'do' }, [query!]);
  }
  store.record(3, { kind: 'failed', run: 1, why: 'why', proof: [] }, Date.now() + 1_000);
  expect(counts()).toEqual([{ id: 2, given: { tasks: 2, reworked: 1 } }, { id: 1, given: null }]);
});

test('a lesson of a removed task stays with its words, and the page has no line of that task to show', async () => {
  await teach();
  const id = store.lessons.all()[0]!.task;
  store.record(id, { kind: 'abandoned', why: 'no' });
  const before = adviser.lessons().lessons;
  const ids = before.filter(({ task }) => task === id).map((lesson) => lesson.id);
  store.inOneGo(() => store.cleaning.remove(id, Date.now()));
  const after = adviser.lessons().lessons;
  expect(after).toEqual(before.map((lesson) => (ids.includes(lesson.id) ? { ...lesson, isAlone: true, shownBy: null } : lesson)));
});

test('your terminal can read its step many times, and its lessons are kept once', async () => {
  await teach();
  await lgtm('start', 'Count the rows on the page', '--quick');
  await lgtm('history', '2');
  expect(received()).toEqual([]);
  await driver.round();
  expect(received()).toEqual([]);
  expect(await lgtm('history', '2')).toContain('Count rows with a query');
  const once = received();
  expect(once).toEqual([{ task: 2, run: 1, step: 'do', lesson: 1 }, { task: 2, run: 1, step: 'do', lesson: 2 }]);
  await lgtm('history', '2');
  await lgtm('history', '2', '--all');
  expect(received()).toEqual(once);
});

test('a step whose work never reached its agent received no lesson', async () => {
  await teach();
  vi.useFakeTimers({ toFake: ['Date'] });
  await lgtm('start', 'Count the rows on the page');
  orca.breaks('Claude did not start the agent');
  await driver.round();
  expect(store.task(2).state).toMatchObject({ kind: 'paused', why: 'Claude did not start the agent' });
  expect(received()).toEqual([]);
  orca.breaks(null);
  vi.setSystemTime(Date.now() + RETRY_AFTER_MS);
  await driver.round();
  await driver.round();
  expect(received()).toMatchObject([{ task: 2, run: 2, lesson: 1 }, { task: 2, run: 2, lesson: 2 }]);
});

test('the brief for a task is the same before and after lgtm counted what its lessons brought', async () => {
  await teach();
  await lgtm('start', 'Count the rows on the page', '--quick');
  await driver.round();
  const before = await lgtm('history', '2');
  expect(before).toMatch(/Count rows with a query[^]*Count rows before the filter runs/);

  // The lesson that stands first gets the bad count, so any use of the counts would show.
  const [query] = store.lessons.all();
  for (const id of [3, 4, 5]) {
    await lgtm('start', `Other ${id}`, '--quick');
    store.record(id, { kind: 'started' }, 1);
    store.lessons.given({ task: id, run: 1, step: 'do' }, [query!]);
    store.record(id, { kind: 'failed', run: 1, why: 'why', proof: [] }, Date.now() + 1_000);
  }
  expect(store.lessons.uses().get(query!.id)).toEqual({ tasks: 4, reworked: 3 });
  expect(await lgtm('history', '2')).toBe(before);
});

test('a later task can correct a lesson or end it', async () => {
  await fail(1);
  await endWell(1);
  const line = lineOf(1, 'Check failed');
  const learned = async (answer: string) => {
    await lgtm('learn');
    await adviser.round();
    await adviser.round();
    orca.says(`LGTM: passed - ok\n${answer}`);
    await adviser.round();
    await adviser.round();
    orca.says('LGTM: passed - saved');
    await adviser.round();
  };
  await learned(`KEEP: 1 | ${line} | One | because\nKEEP: 1 | ${line} | Two | because`);
  await fail(2, 'Next');
  await lgtm('abandon', '2', '--why', 'The idea was wrong');
  const later = lineOf(2, 'Check failed');
  await learned(`CHANGE: L1 | 2 | ${later} | One, but only on phones | unknown\nDROP: L2 | 2 | ${later} | no longer so`);
  expect(store.lessons.all()).toMatchObject([
    { id: 2, state: 'out of date' },
    { id: 1, state: 'in use', text: 'One, but only on phones', cause: null, task: 2, line: later },
  ]);
  expect(store.lessons.untold()).toEqual([]);
});

test('a step that stops after one try does not ask by itself', async () => {
  const team = join(home, 'teams', 'build.yaml');
  writeFileSync(team, readFileSync(team, 'utf8').replaceAll('tries: 2', 'tries: 1'));
  await lgtm('start', 'Filter the list');
  await driver.round();
  await driver.round();
  orca.says('LGTM: failed - too vague');
  await driver.round();
  expect(store.task(1)).toMatchObject({ state: { kind: 'needs-you', why: 'too vague' }, loop: { adviser: true } });
  expect(adviceOf(1)).toBeUndefined();
});

test('the wiki never hears about a lesson you rejected before it was saved there', async () => {
  await fail(1);
  await lgtm('abandon', '1', '--why', 'too big');
  const line = lineOf(1, 'Check failed');
  store.lessons.learned([store.task(1)], { lessons: [{ kind: 'avoid', text: 'One', cause: null, task: 1, line }], changes: [] });
  expect(adviser.lessons().untold).toBe(1);
  adviser.choose(1, 'rejected');
  expect(adviser.lessons().untold).toBe(0);
  await expect(lgtm('learn')).rejects.toThrow('No ended task');
});

test('a wiki that leaves the settings while the adviser writes to it ends the run, and what it did not hear stays untold', async () => {
  await fail(1);
  await lgtm('abandon', '1', '--why', 'too big');
  store.lessons.learned([store.task(1)], { lessons: [{ kind: 'avoid', text: 'One', cause: null, task: 1, line: lineOf(1, 'Check failed') }], changes: [] });
  expect(await lgtm('learn')).toContain('brings the wiki up to date');
  await adviser.round();
  await adviser.round();
  expect(orca.newest().told[0]).toContain(`bring the wiki in ${wiki} up to date`);
  wikiNow = null;
  await adviser.round();
  expect(adviser.lessons()).toMatchObject({ now: { kind: 'idle' }, wiki: false });
  expect(running()).toEqual([]);
  wikiNow = wiki;
  expect(adviser.lessons()).toMatchObject({ untold: 1, wiki: true });
});

test('an adviser that did not start writing yet hears about the wiki that the settings name now', async () => {
  await fail(1);
  await lgtm('abandon', '1', '--why', 'too big');
  store.lessons.learned([store.task(1)], { lessons: [{ kind: 'avoid', text: 'One', cause: null, task: 1, line: lineOf(1, 'Check failed') }], changes: [] });
  await lgtm('learn');
  wikiNow = join(home, 'other', 'wiki');
  await adviser.round();
  expect(orca.newest().told[0]).toContain(`bring the wiki in ${wikiNow} up to date`);
});

test('a task without trouble has nothing to teach', async () => {
  testsPass = true;
  await lgtm('start', 'Easy', '--quick');
  await work(1);
  store.record(1, { kind: 'approved', parts: [] });
  expect(store.task(1).state.kind).toBe('done');
  await expect(lgtm('learn')).rejects.toThrow('No ended task has something new to teach');
});

test('a reading that fails keeps the tasks, and by itself it waits an hour', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  lessonsAfter = 1;
  store.close();
  connect();
  await adviser.round();
  expect(store.lessons.learning()).toBeNull();
  await fail(1);
  await lgtm('abandon', '1', '--why', 'too big');
  await adviser.round();
  await adviser.round();
  await adviser.round();
  orca.becomes('gone');
  await adviser.round();
  expect(adviser.lessons()).toMatchObject({ now: { kind: 'failed', why: 'The adviser stopped before it answered' }, waiting: [{ id: 1 }] });
  await adviser.round();
  expect(store.lessons.learning()).toMatchObject({ kind: 'failed' });
  vi.setSystemTime(Date.now() + 61 * 60_000);
  await adviser.round();
  expect(store.lessons.learning()).toMatchObject({ kind: 'running', tasks: [1] });
});

test('a task gets the wiki pages about the same thing, without the old ones and the session reports', async () => {
  const said = await lgtm('start', 'Make the screenshot tests steady on an overloaded computer');
  expect(said).toContain(`${join(wiki, 'topics', 'screenshots.md')}: an overloaded computer`);
  expect(said).not.toMatch(/invoices|missing-page|old-screenshots|screenshot-report/);
  expect(await lgtm('start', 'Rename a button')).not.toContain('wiki');
});

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { NOTHING_KNOWN } from '../core/brief.ts';
import { lessonRequest } from '../core/lesson.ts';
import { FIRST_MODELS } from '../core/models.ts';
import type { Evidence } from '../core/proof.ts';
import { claudeAgents } from '../host/agents.ts';
import { fakeHost } from '../host/fake.ts';
import { addReadyMadeTeams } from '../store/files.ts';
import { openStore, type Store } from '../store/store.ts';
import { readTeamFiles, saveTeam } from '../store/teams.ts';
import { heirWords, pickRequest } from '../web/contest/rows.ts';
import { othersOf } from '../web/review/Question.tsx';
import { createApp, type Service } from './app.ts';
import { createCommands } from './commands.ts';
import { createDriver } from './driver.ts';
import { fakeSwarmFolders } from './fake-swarm.ts';
import { createModels } from './models.ts';
import { createPost } from './post.ts';
import { createQueue } from './queue.ts';
import { type ContestReview, createReviews, type Reviews } from './review.ts';
import { agentsInUse } from './sessions.ts';
import { createTokens } from './tokens.ts';

const WORKED = 'LGTM: passed - it filters\nSHOWS: 1 | test | keeps the filter\nNOT DONE: nothing';

let home: string;
let store: Store;
let orca: ReturnType<typeof fakeHost>;
/** A command of the chat in `main-1`, or of another process. */
let lgtm: (args: string[], claude?: number | null) => Promise<string>;
let round: () => Promise<void>;
let queue: ReturnType<typeof createQueue>;
let reviews: Reviews;
let versions: Record<string, string>;
let hasBuilder: boolean;
let most: number;

const seen = (run: number, version: string): Evidence => ({
  run, at: Date.now(), version, steady: true, checks: [{ name: 'Tests', command: 'npm test', ok: true, seconds: 1, log: '', end: '', tests: { passed: 3, failed: 0 } }],
  shows: [{ decision: 'd1', kind: 'test', what: 'keeps the filter', result: 'passed', note: '', pictures: [] }],
});

function connect() {
  const limits = { agentsAtOnce: 4, openTasksPerProject: () => most };
  const place = async ({ id }: { id: number }) => ({ kind: 'normal' as const, folder: `C:/shop-${id}` });
  const versionOf = async (folder: string) => versions[folder] ?? 'v1';
  store = openStore(join(home, 'lgtm.db'), { limits, secretsOf: () => [] });
  const post = createPost({ store, runs: orca.runs });
  const models = createModels({ task: store.task, list: () => FIRST_MODELS, inFile: () => null, newestCommit: async () => null, foundIn: async () => [] });
  const tokens = { over: async () => null, limitOf: () => null };
  queue = createQueue({ store, limits, folderOf: () => 'C:/shop', choosePlace: place, oneAtATime: (work) => work() });
  const driver = createDriver({ swarm: fakeSwarmFolders(),
    store, host: orca.host, post, chats: orca.chats, limits, letIn: queue.letIn, makePlace: async () => {}, check: async (task, run) => seen(run, await versionOf(task.place.folder)), versionOf, commitOf: async () => 'c1',
    baseOf: async (_, base) => base, origin: { look: async () => ({ state: 'merged' }), mergeThere: async () => ({ state: 'merged' }), follow: async () => '', leave: async () => {} },
    testTogether: async (_task, _commit, run) => ({ state: 'tested', into: 'main', commit: 'm1', evidence: seen(run, 'v1') }), merge: async () => ({ state: 'merged', into: 'main' }), proofOf: () => 'C:/proof', factsOf: () => ({ failure: '', versions: [] }),
    isInstalled: () => true, knownFor: () => NOTHING_KNOWN, leftOut: async () => [], testsOf: async () => null, models, tokens,
  });
  const command = createCommands({
    home, store, post, limits, stopWork: driver.stop, versionOf, leftOut: async () => [], removeCopy: async () => {},
    startFrom: async () => ({ into: 'main', main: 'main', leaves: [], numbered: 0 }), targetOf: async () => 'main',
    findProject: async () => ({ id: 'shop', project: { name: 'Shop', folder: 'C:/shop', team: 'build', checks: [], env_files: 'leave' as const, merge: 'lgtm' as const, pull_request: { then: 'you' as const, how: 'merge' as const }, open_tasks_per_project: 3, silent_minutes: 10 }, isNew: false }),
    choosePlace: place, knownFor: () => NOTHING_KNOWN, askAdviser: store.task, readTasks: () => '', models, tokens, isInstalled: (agent) => agent !== 'builder' || hasBuilder,
  });
  reviews = createReviews({ hasBuilder: () => hasBuilder,
    proofFolder: join(home, 'proof'), store, limits, silentAfterMs: () => 600_000, teamOf: () => 'Build', stopWork: driver.stop,
    projectOf: () => ({ name: 'Shop', folder: 'C:/shop', team: 'build', checks: [], env_files: 'leave', merge: 'lgtm', pull_request: { then: 'you', how: 'merge' }, open_tasks_per_project: most, silent_minutes: 10 }),
    versionOf, changesSince: async (folder) => ({ version: await versionOf(folder), files: [] }), changesBetween: async () => [], testsOf: async () => null,
    targetOf: async () => 'main', mainOf: async () => 'main', mergeStateOf: async () => ({ state: 'merged', into: 'main' }), newestCommit: async ({ id }) => `tip-${id}`,
    leftOut: async () => [], mergeTrouble: async () => null, goesAlong: async () => [], models, tokens: createTokens({ store, folders: () => [], limit: () => undefined }),
  });
  lgtm = (args, claude = orca.pidIn('main-1')) => command({ args, cwd: 'C:/shop', terminal: 'main-1', claude });
  round = driver.round;
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-contest-'));
  addReadyMadeTeams(home);
  orca = fakeHost();
  orca.opens('main-1');
  [versions, hasBuilder, most] = [{}, true, 3];
  connect();
});
afterEach(() => store.close());

const start = (...more: string[]) => lgtm(['start', 'Filter the list', '--decision', 'Keep the filter', '--handover', 'A cookie was rejected', ...more]);
const kinds = () => store.attemptsOf(1).map(({ step, state }) => `${step} ${state.kind}`);
/** The agent of this task that works now. */
const agentOf = (id: number) => orca.agents().find(({ title, closed }) => !closed && new RegExp(`\\b${id}\\b`).test(title))!;
const says = (id: number, answer: string) => void Object.assign(agentOf(id), { state: 'idle', answer });
/** Brings an attempt from its plan to your check. */
async function toCheck(id: number, plan = 'LGTM: passed - a plan') {
  says(id, plan);
  await round();
  await round();
  says(id, WORKED);
  await round();
  await round();
}

test.each([[['--contest'], 2], [['--contest', '3'], 3], [['--contest=3'], 3]])('%j starts that many attempts, and each gets its own way in its brief', async (option, count) => {
  const said = await start(...option, '--way', 'Use only CSS');
  expect(said).toContain(`It is a contest of ${count} attempts that don't see each other. Together they count as one task:`);
  expect(said).toContain('- Attempt A is task 1. Its way: Use only CSS');
  expect(said).toContain('- Attempt B is task 2. Its way: Build the design you would choose if you started fresh.');
  expect(said).toContain('this chat does none of it');
  expect(said).toContain('changes the database stops');
  await round();
  await round();
  expect(orca.agents().map(({ role }) => role)).toEqual(Array(count).fill('tech-lead'));
  const [a, b] = [agentOf(1).told[0]!, agentOf(2).told[0]!];
  expect(a).toContain('The way of this work: Use only CSS');
  expect(b).toContain('started fresh');
  for (const told of [a, b]) {
    expect(told).toContain("Other agents solve this same task too, each alone, and the user picks one result. Don't look for the others");
    expect(told).toContain('A cookie was rejected');
    expect(told).toContain('1. Keep the filter');
    expect(told).toContain('Plan no change of the database');
  }
  expect(a).not.toMatch(/task 2|started fresh/);
  expect(b).not.toMatch(/task 1\b|Use only CSS/);
});

test('the builder does the work of every attempt, and your chat is told nothing', async () => {
  await start('--contest');
  await round();
  await toCheck(1);
  expect(kinds()).toEqual(['you your-turn', 'plan running']);
  await toCheck(2);
  expect(kinds()).toEqual(['you your-turn', 'you your-turn']);
  const builders = orca.agents().filter(({ role }) => role === 'builder');
  expect(builders.map(({ folder }) => folder)).toEqual(['C:/shop-1', 'C:/shop-2']);
  expect(builders[0]!.told[0]).toContain('The way of this work');
  expect(orca.wakes).toEqual([]);
  expect(store.openTasks().every(({ message }) => message === undefined)).toBe(true);
});

test.each<[string[], string]>([
  [['--contest', '--quick'], 'Use --contest or --quick, not both'],
  [['--contest', '--loop', '5'], 'Use --contest or --loop, not both'],
  [['--contest', '1'], 'A contest has 2 or 3 attempts'],
  [['--contest', '4'], 'A contest has 2 or 3 attempts'],
  [['--contest='], 'A contest has 2 or 3 attempts'],
  [['--way', 'Use CSS'], 'use it together with --contest'],
  [['--contest', '--way', 'a', '--way', 'b', '--way', 'c'], 'There are 3 ways for 2 attempts'],
  [['--contest', '--part', 'high, database | Add a column'], 'A part changes the database'],
  [['--contest', '--decision', 'judge | It reads well'], 'Only a loop has an agent that judges'],
])('%j starts nothing', async (more, why) => {
  await expect(start(...more)).rejects.toThrow(why);
  expect(store.openTasks()).toEqual([]);
});

test('nothing starts without the builder', async () => {
  hasBuilder = false;
  await expect(start('--contest')).rejects.toThrow('In a contest the agent builder does the work of this chat');
  expect(store.openTasks()).toEqual([]);
});

test('a team that works in rounds can have a contest, and then it has none', async () => {
  const { team, version } = readTeamFiles(home).find(({ id }) => id === 'build')!;
  saveTeam(home, 'build', version, { ...team!, loop: 5 });
  await start('--contest');
  expect(store.task(1).loop.rounds).toBeUndefined();
});

test('in a full project the whole contest waits at one place, and comes in together', async () => {
  most = 1;
  await lgtm(['start', 'First', '--handover', 'x']);
  const said = await start('--contest', '3');
  expect(said).toContain('Task 2 did not start yet. It is in the queue, place 1');
  await lgtm(['start', 'Last', '--handover', 'x']);
  expect(await lgtm(['history', '5'])).toContain('in the queue, place 2');
  await round();
  expect(store.openTasks().filter(({ state }) => state.kind === 'queued')).toHaveLength(4);
  await lgtm(['abandon', '1', '--why', 'no']);
  await round();
  expect(store.openTasks().filter(({ state }) => state.kind === 'queued').map(({ id }) => id)).toEqual([5]);
});

test('the page takes a whole contest out of the queue, and none of it when an attempt has begun', async () => {
  most = 1;
  await lgtm(['start', 'First', '--handover', 'x']);
  await start('--contest');
  queue.remove(3);
  expect([2, 3].map((id) => store.task(id).state.kind)).toEqual(['abandoned', 'abandoned']);
});

test('a contest in the queue keeps its number on the page when attempt A ended, so you can still sort and remove it', async () => {
  most = 1;
  await lgtm(['start', 'First', '--handover', 'x']);
  await start('--contest', '3');
  await lgtm(['start', 'Last', '--handover', 'x']);
  await lgtm(['abandon', '2', '--why', 'Too small']);
  const lines = async () => (await reviews.list()).filter((line) => line.queue).sort((a, b) => a.queue!.place - b.queue!.place).map(({ id }) => id);
  expect(await lines()).toEqual([2, 5]);
  queue.sort('shop', [5, 2]);
  expect(await lines()).toEqual([5, 2]);
  queue.sort('shop', [2, 5]);
  expect(await lines()).toEqual([2, 5]);
  queue.remove(2);
  expect([3, 4].map((id) => store.task(id).state.kind)).toEqual(['abandoned', 'abandoned']);
  expect(() => queue.remove(2)).toThrow('left the queue already');
  expect(await lines()).toEqual([5]);
});

test('a plan that changes the database stops its attempt, and the other one goes on', async () => {
  await start('--contest');
  await round();
  says(1, 'LGTM: passed - a plan\nPART: high, database, for 1 | Add a column');
  await round();
  expect(kinds()).toEqual(['plan needs-you', 'plan running']);
  expect(await lgtm(['history', '1'])).toContain('This plan changes the database. Two attempts can not do that side by side');
  await lgtm(['retry', '1', '--why', 'Keep it in the link']);
  await round();
  expect(agentOf(1).told[0]).toContain('Keep it in the link');
  expect(agentOf(1).told[0]).toContain('Parts:\n- none');
});

test('a plan that changes the database stops its attempt also when the contest began with parts, and those stay', async () => {
  await start('--contest', '--part', 'low | Colours');
  await round();
  const plan = 'LGTM: passed - a plan\nPART: low | Other colours\nPART: high, database, for 1, after 1 | Add a column';
  says(1, plan);
  says(2, 'LGTM: passed - a plan\nPART: low | Show the size of the database');
  await round();
  expect(kinds()).toEqual(['plan needs-you', 'do ready']);
  expect(store.task(1).parts).toMatchObject([{ id: 'p1', name: 'Colours' }, { id: 'p2', name: 'Add a column', risk: 'high', changesDatabase: true, decisions: ['d1'] }]);
  await lgtm(['retry', '1', '--why', 'Keep it in the link']);
  expect(store.task(1).parts.map(({ name }) => name)).toEqual(['Colours']);
  await round();
  says(1, plan);
  await round();
  await reviews.goOnAlone(1);
  expect(store.task(1)).toMatchObject({ step: 'do', parts: [{ name: 'Colours' }, { name: 'Add a column', risk: 'high' }] });
});

test.each([[[]], [['--part', 'low | Colours']]])('a PART line that lgtm can not read stops the attempt when it names the database, with %j', async (parts) => {
  await start('--contest', ...parts);
  await round();
  says(1, 'LGTM: passed - a plan\nPART 1: high, database, add a column');
  await round();
  expect(kinds()).toEqual(['plan needs-you', 'plan running']);
  expect((await reviews.readContest(1)).attempts[0]!.heldForDatabase).toBe(true);
});

test('a question names its attempt, and your answer goes to the other one as a decision', async () => {
  await start('--contest');
  await round();
  for (const id of [1, 2]) says(id, 'LGTM: passed - a plan');
  await round();
  await round();
  says(2, 'LGTM: asks - Newest first?');
  await round();
  const said = await lgtm(['decide', '2', 'Yes', '--answer', '1']);
  expect(said).toContain('Saved. Also for attempt A.');
  expect(store.task(1).decisions.map(({ text }) => text)).toEqual(['Keep the filter', 'Yes\nYour answer to: Newest first?']);
  await round();
  expect(agentOf(2).told.at(-1)).toContain('Yes');
  await lgtm(['decide', '2', 'Only in B', '--only', '--under', '1']);
  expect(store.task(2).decisions).toHaveLength(3);
  expect(store.task(1).decisions).toHaveLength(2);
});

test('an answer for all says which attempt is ready and can not hear it', async () => {
  const words = 'Attempt A is ready already, so no agent there hears this. If it changes something for A, press "Ask A for a change"';
  await start('--contest', '3');
  await round();
  await toCheck(1);
  for (const id of [2, 3]) says(id, 'LGTM: passed - a plan');
  await round();
  await round();
  says(2, 'LGTM: asks - Newest first?');
  await round();
  const { others, unheard } = othersOf(await reviews.read(2));
  expect(others).toBe('the other attempts');
  expect(unheard).toContain(words);
  expect(unheard).not.toContain('Attempt C');
  const said = await lgtm(['decide', '2', 'Yes', '--answer', '1']);
  expect(said).toContain(`Also for attempt A and attempt C. ${words}`);
  // What the words say to do reaches an agent, with the decision.
  reviews.comment(1, null, 'Follow the new decision');
  reviews.askForChanges(1);
  await round();
  expect(agentOf(1).told[0]).toContain('Your answer to: Newest first?');
  expect(await lgtm(['decide', '2', 'Blue'])).not.toContain('is ready already');
});

test('the number of an earlier decision fits each attempt', async () => {
  await start('--contest');
  await lgtm(['decide', '2', 'Only in B', '--only']);
  await lgtm(['decide', '2', 'Blue', '--under', '1']);
  await lgtm(['decide', '2', 'Dark blue', '--under', '2']);
  expect(store.task(1).decisions.map(({ text, after }) => [text, after])).toEqual([['Keep the filter', undefined], ['Blue', 'd1'], ['Dark blue', undefined]]);
  expect(store.task(2).decisions.map(({ after }) => after)).toEqual([undefined, undefined, 'd1', 'd2']);
});

test('an attempt at work hears nothing of the others, also when it asks lgtm', async () => {
  await start('--contest');
  await round();
  expect(await lgtm(['history', '1'])).toContain('Attempt A of 2 in a contest. The others: task 2 (attempt B). The user picks one of them.');
  const own = orca.opens(null, 'chat of agent-1');
  expect(await lgtm(['history', '1'], own)).not.toContain('task 2');
  await lgtm(['decide', '1', 'I use a map'], own);
  expect(store.task(2).decisions).toHaveLength(1);
});

test('an agent of lgtm ends no attempt of a contest, neither its own nor another one', async () => {
  await start('--contest');
  await round();
  const own = orca.opens(null, 'chat of agent-1');
  for (const id of ['1', '2']) await expect(lgtm(['abandon', id, '--why', 'Mine is better'], own)).rejects.toThrow('only the user ends an attempt of a contest');
  expect(kinds()).toEqual(['plan running', 'plan running']);
  expect(await lgtm(['abandon', '2', '--why', 'Too big'])).toContain('Abandoned');
});

test('your chat can not do the work or ask in the place of an attempt', async () => {
  await start('--contest');
  await round();
  await expect(lgtm(['done', '1', '--run', '1', '--why', 'x', '--not-done', 'nothing'])).rejects.toThrow('not of this terminal');
  await expect(lgtm(['ask', '1', 'Which?'])).rejects.toThrow('its agent asks the user itself');
});

test('a link goes to all attempts, and comes off all of them', async () => {
  const { id: first } = (await lgtm(['start', 'First', '--handover', 'x']), store.task(1));
  await start('--contest');
  await lgtm(['link', '3', '--after', `${first} | needs its table`]);
  expect([2, 3].map((id) => store.task(id).after)).toEqual([[1], [1]]);
  await lgtm(['unlink', '2', '--after', '1']);
  expect([2, 3].map((id) => store.task(id).after)).toEqual([[], []]);
});

test('an attempt that you abandon leaves the other one alone, which then is a task like any other', async () => {
  await start('--contest');
  await round();
  await lgtm(['abandon', '1', '--why', 'Too big']);
  expect(orca.agents()[0]!.closed).toBe(true);
  expect(await lgtm(['history', '2'])).toContain('This one goes on alone.');
  says(2, 'LGTM: passed - a plan\nPART: high, database, for 1 | Add a column');
  await round();
  await round();
  expect(kinds()).toEqual(['plan abandoned', 'do running']);
  expect(agentOf(2).told[0]).not.toContain('Other agents solve');
});

test('the lesson reader hears that an attempt ended because you picked another one', () => {
  store.create({ project: 'shop', title: 'Filter', decisions: [], parts: [], loop: readTeamFiles(home).find(({ id }) => id === 'build')!.team!, chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: 'x' }, attempts: ['', ''].map((way) => ({ way, place: { kind: 'normal', folder: 'x' } })) });
  store.record(1, { kind: 'abandoned', why: 'You picked attempt B' });
  const request = lessonRequest([store.lessons.withLines(store.task(1))], []);
  expect(request).toContain('It was one of 2 attempts at the same work, and it ended with: "You picked attempt B". That the user picked another one is no lesson.');
  expect(request).not.toContain('The user abandoned it.');
});

/** Both attempts of a contest wait for your check. */
async function bothReady() {
  await start('--contest');
  await round();
  await toCheck(1);
  await toCheck(2);
}
/** What the page of a contest showed of this attempt. */
const seenOf = async (id: number) => {
  const { version, commit, goesAlong } = (await reviews.readContest(1)).attempts.find((one) => one.id === id)!;
  return { version, commit, goesAlong };
};

test('the list has one line for a contest, which waits until all attempts are ready', async () => {
  await start('--contest');
  await round();
  await toCheck(1);
  const [line, ...others] = await reviews.list();
  expect(others).toEqual([]);
  expect(line).toMatchObject({
    id: 1, title: 'Filter the list', now: '1 of 2 attempts is ready', alert: 'grey',
    contest: { id: 1, alone: false, attempts: [{ id: 1, letter: 'A', says: 'Ready', alert: 'amber' }, { id: 2, letter: 'B', says: 'Plan', alert: 'grey' }] },
  });
  await toCheck(2);
  expect((await reviews.list())[0]).toMatchObject({ now: 'Ready for you to pick one', alert: 'amber', state: 'your-turn' });
});

test('an attempt that stops waits for the other one too, and when all stopped the contest needs you', async () => {
  await start('--contest');
  await round();
  for (const id of [1, 2]) {
    for (let i = 0; i < 2; i++) {
      says(id, 'LGTM: failed - no plan fits');
      await round();
      await round();
    }
    expect((await reviews.list())[0]).toMatchObject(id === 1 ? { now: '0 of 2 attempts are ready', alert: 'grey' } : { now: 'Both attempts stopped', alert: 'red' });
  }
});

test('you pick one while the other still works, and its agent ends', async () => {
  await start('--contest');
  await round();
  await toCheck(1);
  const other = agentOf(2);
  await reviews.approve(1, [], await seenOf(1));
  expect(kinds()).toEqual(['review ready', 'plan abandoned']);
  expect(other.closed).toBe(true);
  await round();
  says(1, 'LGTM: passed - no faults');
  for (let i = 0; i < 4; i++) await round();
  expect(store.task(1).state.kind).toBe('done');
  expect(await reviews.list()).toMatchObject([{ id: 1, now: 'Done and merged into main', contest: { alone: true, attempts: [{ says: 'Done' }, { says: 'Ended' }] } }]);
});

/** What the page does, with the real server behind its requests. */
async function onPage(path: string, body?: unknown) {
  const app = createApp({ token: 'x', port: 4517, tailscale: async () => null, webDir: home, proofDir: home, service: () => ({ reviews }) as unknown as Service });
  return app.request(`http://lgtm.localhost:4517${path}`, {
    headers: { host: 'lgtm.localhost:4517', cookie: 'lgtm=x', origin: 'http://lgtm.localhost:4517', 'content-type': 'application/json' },
    ...(body !== undefined && { method: 'POST', body: JSON.stringify(body) }),
  });
}

test('one press picks an attempt with several parts, each high-risk one ticked, or it changes nothing', async () => {
  await start('--contest', '--part', 'low | Colours', '--part', 'high | Sign in', '--part', 'high | Payment');
  await round();
  await toCheck(1);
  await toCheck(2);
  const { attempts } = (await (await onPage('/api/contests/1')).json()) as ContestReview;
  const pick = async (looked: string[]) => {
    const { path, body } = pickRequest(attempts[0]!, looked);
    return onPage(path, body);
  };
  const half = await pick(['p2']);
  expect([half.status, await half.text()]).toEqual([400, 'Approve each high-risk part on its own']);
  expect(store.task(1).state).toEqual({ kind: 'your-turn', approved: [] });
  expect((await pick(['p2', 'p3'])).status).toBe(204);
  expect(kinds()).toEqual(['review ready', 'you abandoned']);
});

test('after a stop right behind the pick, only the agent of the attempt that ended goes away', async () => {
  const name = (id: string) => ({ name: `lgtm ${id}`, at: 0, id, chat: `chat of ${id}` });
  await start('--contest');
  await lgtm(['start', 'Another one', '--handover', 'x']);
  await round();
  await toCheck(1);
  // Task 2 and task 3 still have their agents, and this writes them down as the real host does.
  const [ended, working] = [2, 3].map((id) => store.task(id).state).map((state) => (state.kind === 'running' ? state.agent!.id : ''));
  for (const id of [ended!, working!]) store.agents.add(name(id));
  // The pick is saved, and lgtm stops before it tells the other agent.
  store.record(1, { kind: 'approved', parts: [] });
  store.close();
  connect();

  const removed: string[] = [];
  // Your own chat is on the list of Claude too, and its name says nothing.
  const listed = [ended, working, 'yours'].map((id) => ({ id, sessionId: `chat of ${id}`, cwd: 'C:/shop', name: 'lgtm 2 Plan', status: 'busy' }));
  const agents = claudeAgents({
    started: store.agents, inUse: () => agentsInUse(store), projects: home,
    run: async ([what, id]) => (what === 'rm' && removed.push(id!), { ok: true, out: JSON.stringify(listed), err: '' }),
  });
  await agents.removeLeftovers();
  expect(removed).toEqual([ended]);
  await agents.removeLeftovers();
  expect(removed).toEqual([ended]);
});

test('two picks at once give one picked attempt', async () => {
  await bothReady();
  const [a, b] = [await seenOf(1), await seenOf(2)];
  const went = await Promise.allSettled([reviews.approve(1, [], a), reviews.approve(2, [], b)]);
  expect(went.map(({ status }) => status)).toEqual(['fulfilled', 'rejected']);
  expect((went[1] as PromiseRejectedResult).reason.message).toBe('Attempt A goes on already, so this one ended. Load the page again');
  expect(kinds()).toEqual(['review ready', 'you abandoned']);
});

test('a version that came after you looked is not picked, and nothing ends', async () => {
  await bothReady();
  const before = await seenOf(2);
  versions['C:/shop-2'] = 'v2';
  await expect(reviews.approve(2, [], before)).rejects.toThrow('The code changed after this page was loaded');
  expect(kinds()).toEqual(['you your-turn', 'you your-turn']);
  // What changed in one attempt says nothing about the other one.
  await reviews.approve(1, [], await seenOf(1));
  expect(kinds()).toEqual(['review ready', 'you abandoned']);
});

test('you ask one attempt for a change, and the contest waits for it again', async () => {
  await bothReady();
  reviews.comment(2, null, 'Larger letters');
  reviews.askForChanges(2);
  expect(kinds()).toEqual(['you your-turn', 'do ready']);
  expect((await reviews.list())[0]).toMatchObject({ now: '1 of 2 attempts is ready', alert: 'grey' });
  await round();
  expect(agentOf(2).told[0]).toContain('Larger letters');
});

test('the checks of an attempt that changes its code after them say so, and those of the other one do not', async () => {
  await bothReady();
  reviews.comment(2, null, 'Larger letters');
  reviews.askForChanges(2);
  const changed = async () => (await reviews.readContest(1)).attempts.map(({ checks, inShort }) => [checks[0]!.ok, !!inShort.checked.changed]);
  expect(await changed()).toEqual([[true, false], [true, false]]);
  versions['C:/shop-2'] = 'v2';
  expect(await changed()).toEqual([[true, false], [true, true]]);
});

test('the page says that you picked an attempt only when you did', async () => {
  const words = async () => heirWords((await reviews.readContest(1)).line);
  await bothReady();
  await lgtm(['abandon', '1', '--why', 'Too big']);
  expect(await words()).toBe('Attempt B goes on alone');
  // Your yes comes when there is nothing left to choose.
  await reviews.approve(2, [], await seenOf(2));
  expect(await words()).toBe('Attempt B goes on alone');
  await lgtm(['abandon', '2', '--why', 'Too big']);
  expect(await words()).toBe('Attempt B went on alone');
});

test('the page says which attempt you picked', async () => {
  await bothReady();
  await reviews.approve(2, [], await seenOf(2));
  expect(heirWords((await reviews.readContest(1)).line)).toBe('You picked attempt B');
});

test('you can pick none, once', async () => {
  await bothReady();
  await reviews.pickNone(2);
  expect(kinds()).toEqual(['you abandoned', 'you abandoned']);
  expect(await reviews.list()).toMatchObject([{ id: 1, now: 'You picked none of the attempts', open: false }]);
  await expect(reviews.pickNone(1)).rejects.toThrow('over already');
});

test('the page of a contest still opens after you removed attempts, also the first one and the one you picked', async () => {
  await bothReady();
  await reviews.approve(2, [], await seenOf(2));
  const gone = (id: number) => store.inOneGo(() => store.cleaning.remove(id, Date.now()));
  gone(1);
  const left = await reviews.readContest(1);
  expect(left.attempts.map(({ id }) => id)).toEqual([2]);
  expect(left.line).toMatchObject({ id: 2, contest: { id: 1, letter: 'B', of: 2, attempts: [{ id: 2 }] } });
  expect(heirWords(left.line)).toBe('You picked attempt B');
  expect((await reviews.read(2)).contest).toMatchObject({ id: 1, of: 2 });
  store.record(2, { kind: 'abandoned', why: 'no' });
  gone(2);
  await expect(reviews.readContest(1)).rejects.toThrow('There is no task 1');
  expect((await reviews.list()).filter(({ contest }) => contest)).toEqual([]);
});

test('a contest whose picked attempt is gone does not say that you picked none', async () => {
  await bothReady();
  await reviews.approve(2, [], await seenOf(2));
  store.record(2, { kind: 'abandoned', why: 'no' });
  store.inOneGo(() => store.cleaning.remove(2, Date.now()));
  expect((await reviews.readContest(1)).line).toMatchObject({ id: 1, now: 'This contest is over', open: false });
});

test('an attempt with a change of the database goes on alone when you say so, and you check it later', async () => {
  await start('--contest');
  await round();
  const other = agentOf(1);
  says(2, 'LGTM: passed - a plan\nPART: high, database, for 1 | Add a column');
  await round();
  expect((await reviews.readContest(1)).attempts.map(({ heldForDatabase }) => heldForDatabase)).toEqual([false, true]);
  await expect(reviews.goOnAlone(1)).rejects.toThrow('does not wait for that');
  await reviews.goOnAlone(2);
  expect(other.closed).toBe(true);
  expect(kinds()).toEqual(['plan abandoned', 'do ready']);
  expect(store.task(1).state).toEqual({ kind: 'abandoned', why: 'You let attempt B go on alone' });
  expect(store.task(2).approvedCommit).toBeUndefined();
});

test.each([[true, 2], [false, 1]])('an answer on the page with forAll %s reaches that many attempts', async (forAll, count) => {
  await start('--contest');
  await round();
  for (const id of [1, 2]) says(id, 'LGTM: passed - a plan');
  await round();
  await round();
  says(2, 'LGTM: asks - Newest first?\nOPTION: Yes');
  await round();
  expect((await reviews.list())[0]).toMatchObject({ now: 'Attempt B: builder asks you: Newest first?', alert: 'amber', asks: true, questionNumber: 1, contest: { letter: 'B' } });
  reviews.answer(2, { question: 'Newest first?', number: 1, text: 'Yes', forAll });
  expect([1, 2].filter((id) => store.task(id).decisions.some(({ text }) => text.startsWith('Yes')))).toHaveLength(count);
});

test('a task that waits for a contest names it by one number, and the page can end a wait for one that you gave up', async () => {
  await start('--contest');
  await lgtm(['start', 'After it', '--handover', 'x', '--after', '2 | uses the filter']);
  const after = async () => (await reviews.list()).find(({ id }) => id === 3)!;
  expect(await after()).toMatchObject({ after: [1], afterWhy: { 1: 'uses the filter' } });
  await reviews.pickNone(1);
  reviews.stopWaiting(3, 1);
  expect(store.task(3).after).toEqual([]);
});

test('the command that the page names ends the wait for a contest, whichever attempt the task waits for', async () => {
  await start('--contest');
  await lgtm(['start', 'After it', '--handover', 'x', '--after', '2 | uses the filter']);
  expect(() => reviews.stopWaiting(3, 1)).toThrow('run lgtm unlink 3 --after 1');
  expect(await lgtm(['unlink', '3', '--after', '1'])).toContain('Saved.');
  expect(store.task(3).after).toEqual([]);
});

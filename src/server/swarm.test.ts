import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, onTestFinished, test, vi } from 'vitest';
import { NOTHING_KNOWN } from '../core/brief.ts';
import { landingOf } from '../core/loop.ts';
import { FIRST_MODELS } from '../core/models.ts';
import { branchOf, type Place } from '../core/place.ts';
import type { Evidence } from '../core/proof.ts';
import { teamOf } from '../core/swarm.ts';
import { openQuestionsOf, type Task } from '../core/task.ts';
import { changesSince, commitOf, versionOf } from '../folders/snapshot.ts';
import { findCopy, makeCopy, removeCopy, targetOf } from '../folders/copy.ts';
import { baseOf, startOf, tipOf } from '../folders/merge.ts';
import { choosePlace } from '../folders/place.ts';
import { fakeHost } from '../host/fake.ts';
import { addReadyMadeTeams } from '../store/files.ts';
import { openStore, type Store } from '../store/store.ts';
import { createCommands } from './commands.ts';
import { createDriver } from './driver.ts';
import { createModels } from './models.ts';
import { createPost } from './post.ts';
import { createQueue } from './queue.ts';
import { createRemoval } from './removal.ts';
import { agentsInUse } from './sessions.ts';
import { createSwarmFolders } from './swarm-folders.ts';
import type { SwarmFolders } from './swarm.ts';

/** The project, its copies and branches are real. Only the agents and the checks are not. */
let home: string;
let project: string;
let store: Store;
let orca: ReturnType<typeof fakeHost>;
let driver: ReturnType<typeof createDriver>;
let removal: ReturnType<typeof createRemoval>;
let lgtm: (...args: string[]) => Promise<string>;
let limits: { agentsAtOnce: number; openTasksPerProject: () => number };
let hasBuilder: boolean;
let checksPass: boolean;
let over: { used: number; limit: number } | null;
/** What a test changes in the folders of a swarm. */
let folders: Partial<SwarmFolders>;
/** lgtm can't read the folder of a task for a moment. */
let folderFails: boolean;

const git = (folder: string, ...args: string[]) => execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
function write(folder: string, file: string, text = file): void {
  mkdirSync(dirname(join(folder, file)), { recursive: true });
  writeFileSync(join(folder, file), text);
}
function commit(folder: string, file: string, text = file): void {
  write(folder, file, text);
  git(folder, 'add', '-A');
  git(folder, 'commit', '-qm', file);
}

function connect() {
  store = openStore(join(home, 'lgtm.db'), { limits, secretsOf: () => [] });
  const post = createPost({ store, runs: orca.runs });
  const models = createModels({ task: store.task, list: () => FIRST_MODELS, inFile: () => null, newestCommit: async () => null, foundIn: async () => [] });
  const placeFor: Parameters<typeof createSwarmFolders>[0]['placeFor'] = (task, also) => choosePlace(task, [...store.openTasks().flatMap((one) => [one, ...(teamOf(one)?.mates ?? [])]), ...also], async () => true);
  const choose = (task: { id: number; projectFolder: string }, also: { place: Place }[] = []) => choosePlace(task, [...store.openTasks(), ...also], async () => true);
  const projectOf = () => ({ name: 'Shop', folder: project, team: 'build', checks: [{ name: 'Tests', run: 'npm test', minutes: 5 }], env_files: 'leave' as const, merge: 'hand' as const, pull_request: { then: 'you' as const, how: 'merge' as const }, open_tasks_per_project: 3, silent_minutes: 10 });
  const seen = (run: number): Evidence => ({ run, at: 0, version: 'v1', steady: true, checks: [{ name: 'Tests', command: 'npm test', ok: checksPass, seconds: 1, log: '', end: '' }], shows: [] });
  const leftOut = async ({ id, place }: Task) => (await changesSince(place.folder, (await tipOf(project, place.kind === 'copy' ? place.branch : branchOf(id)))!)).files.map(({ path }) => path);
  const tokens = { over: async () => over, limitOf: () => null };
  const queue = createQueue({ store, limits, folderOf: () => project, choosePlace: choose, oneAtATime: (work) => work() });
  driver = createDriver({
    swarm: { ...createSwarmFolders({ projectOf, placeFor, oneAtATime: (work) => work() }), ...folders },
    store, host: orca.host, chats: orca.chats, post, limits, letIn: queue.letIn, proofOf: () => 'C:/proof', factsOf: () => ({ failure: '', versions: [] }), isInstalled: () => true, knownFor: () => NOTHING_KNOWN, testsOf: async () => null, leftOut, models, tokens,
    makePlace: async (task) => {
      if (task.place.kind === 'copy') await makeCopy(project, task.place, 'leave', async () => store.beginAt(task.id, await startOf(project, await targetOf(project, task), landingOf(task.loop))));
    },
    versionOf: async (folder) => { if (folderFails) throw new Error('no folder'); return versionOf(folder); }, commitOf, baseOf: async (folder, base, task) => baseOf(folder, base, await targetOf(folder, task)), check: async (_, run) => seen(run),
    testTogether: async () => ({ state: 'nothing', into: 'main' }), merge: async () => ({ state: 'merged', into: 'main' }),
    origin: { look: async () => ({ state: 'merged' }), mergeThere: async () => ({ state: 'merged' }), follow: async () => '', leave: async () => {} },
  });
  const command = createCommands({
    home, store, post, limits, stopWork: driver.stop, versionOf, leftOut, removeCopy: async () => {}, choosePlace: choose, models, tokens,
    startFrom: async () => ({ into: 'main', main: 'main', leaves: [], numbered: 0 }), targetOf: async () => 'main', findProject: async () => ({ id: 'shop', project: projectOf(), isNew: false }),
    knownFor: () => NOTHING_KNOWN, askAdviser: store.task, isInstalled: (agent) => agent !== 'builder' || hasBuilder, readTasks: () => '',
  });
  lgtm = (...args) => command({ args, cwd: project, terminal: 't', claude: orca.pidIn('t') });
  removal = createRemoval({
    store, files: { of: () => ({ pictures: { files: 0, bytes: 0 }, other: { files: 0, bytes: 0 } }), problem: () => null } as never, worksOn: driver.worksOn, backUp: () => ({ name: 'b' }) as never, cleanUp: () => 0,
    copies: {
      of: async ({ place }) => (place.kind === 'copy' && existsSync(place.folder) ? findCopy(project, place) : null),
      remove: async ({ place }, agreed) => { if (place.kind === 'copy') await removeCopy(project, place, agreed); },
      hasBranch: async ({ place }) => place.kind === 'copy' && (await tipOf(project, place.branch)) !== null,
    },
  });
}
/** lgtm stops in the middle and comes back. Its agents go on meanwhile. */
function restart(): void {
  store.close();
  connect();
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-swarm-'));
  project = join(home, 'shop');
  mkdirSync(project);
  git(project, 'init', '-qb', 'main');
  for (const [name, value] of [['user.name', 't'], ['user.email', 't@example.com'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']] as const) git(project, 'config', name, value);
  commit(project, 'src/shared.ts', 'one\ntwo\nthree\n');
  addReadyMadeTeams(home);
  orca = fakeHost();
  orca.opens('t');
  limits = { agentsAtOnce: 8, openTasksPerProject: () => 3 };
  [hasBuilder, checksPass, over, folders, folderFails] = [true, true, null, {}, false];
  connect();
});
afterEach(() => store.close());

const NAMES = ['Export', 'List', 'Mail', 'Login', 'Help', 'Log'];
const planOf = (count: number) => [
  'LGTM: passed - a plan', ...NAMES.slice(0, count).map((name) => `PART: medium | ${name}`),
  ...NAMES.slice(0, count).map((name, i) => `FILES: ${i + 1} | src/${name.toLowerCase()}/`), 'SHARES: nothing',
].join('\n');
const startAs = (title: string, ...more: string[]) => lgtm('start', title, '--decision', 'Keep the filter', '--handover', 'A cookie was rejected', '--swarm', ...more);
const start = (...more: string[]) => startAs('Filter the list', ...more);
const task = (id = 1) => store.task(id);
const team = (id = 1) => teamOf(task(id))!;
const states = (id = 1) => team(id).mates.map(({ state }) => state.kind);
const lines = () => store.history(1).map(({ what }) => what);
/** The agent with this number that works on the step now. */
const agent = (number: number, id = 1) => orca.agents().filter(({ closed, title }) => !closed && title.includes(`${id}`) && title.endsWith(number === 1 ? ' Do' : ` Do ${number}`)).at(-1);
const working = () => orca.agents().filter(({ closed }) => !closed).length;
const says = (number: number, answer: string, id = 1) => void Object.assign(agent(number, id)!, { state: 'idle', answer });
/** The first agent has the parts of one that stopped. */
const doesTheRest = () => agent(1)?.told[0]!.includes('It stopped because');
const folderOf = (number: number) => (number === 1 ? task().place.folder : team().mates.find((mate) => mate.number === number)!.place.folder);
const WORKED = 'LGTM: passed - it works\nNOT DONE: nothing';
function finishes(number: number, file = `src/${NAMES[number - 1]!.toLowerCase()}/a.ts`, text = file): void {
  commit(folderOf(number), file, text);
  says(number, WORKED);
}
async function until(what: () => unknown, most = 30): Promise<void> {
  for (let i = 0; i < most; i++) {
    if (what()) return;
    await driver.round();
  }
  throw new Error(`It did not happen. ${JSON.stringify(task().state)} ${JSON.stringify(teamOf(task())?.mates)} ${lines().join(' / ')}`);
}
/** Brings a task to the start of its work with this many parts that are apart. */
async function planned(count: number, ...more: string[]): Promise<void> {
  await start(...more);
  await until(() => task().state.kind === 'running');
  orca.says(planOf(count));
  await until(() => teamOf(task()));
}
async function atWork(count: number, ...more: string[]): Promise<void> {
  await planned(count, ...more);
  await until(() => Array.from({ length: teamOf(task())!.mates.length + 1 }, (_, i) => agent(i + 1)).every(Boolean));
}
const inBranch = (file: string) => existsSync(join(task().place.folder, file));
const branches = () => git(project, 'for-each-ref', '--format=%(refname:short)', 'refs/heads').split(/\r?\n/);

describe('how many agents', () => {
  test.each([[2, [2, 1]], [3, [3, 1, 2]], [3, [1, 2, 3]], [5, [4, 2, 1, 5, 3]]])('%i agents work at the same time and finish in the order %j', async (count, order) => {
    await atWork(count);
    expect(working()).toBe(count);
    expect(new Set(Array.from({ length: count }, (_, i) => folderOf(i + 1))).size).toBe(count);
    expect(agentsInUse(store)).toHaveLength(count);
    for (const number of order) {
      expect(task().step).toBe('do');
      finishes(number);
      await driver.round();
      await driver.round();
    }
    await until(() => task().step !== 'do');
    for (const name of NAMES.slice(0, count)) expect(inBranch(`src/${name.toLowerCase()}/a.ts`)).toBe(true);
    // Joined in the order of the parts, whoever was first.
    expect(git(task().place.folder, 'log', '--merges', '--first-parent', '--reverse', '--format=%s').split(/\r?\n/)).toHaveLength(count - 1);
    await until(() => team().mates.every(({ cleaned }) => cleaned));
    expect(branches()).toEqual(['lgtm/task-1', 'main']);
    expect(git(project, 'worktree', 'list').split(/\r?\n/)).toHaveLength(2);
    expect(store.history(1).findLast(({ step }) => step === 'do')!.why).toContain(`${count} agents did this step at the same time`);
  });

  test('more parts than agents are shared out, and --swarm 2 is a lower limit', async () => {
    await atWork(6, '2');
    expect(working()).toBe(2);
    expect([team().first, ...team().mates].flatMap(({ parts }) => parts).toSorted()).toEqual(['p1', 'p2', 'p3', 'p4', 'p5', 'p6']);
  });

  test('a plan that can not be split is done by one agent, and the history says why', async () => {
    await start();
    await until(() => task().state.kind === 'running');
    const silent = 'LGTM: passed - a plan\nPART: medium | Export\nPART: medium | List';
    orca.says(silent);
    await until(() => orca.newest().told.length === 2);
    orca.says(silent);
    await until(() => agent(1));
    // Asked once, because a planner that does not know it must not go round in circles.
    expect(orca.agents()[0]!.told).toHaveLength(2);
    expect(working()).toBe(1);
    expect(task().swarm!.split).toHaveProperty('why');
    expect(lines()).toContain('One agent does Do');
    finishes(1);
    await until(() => task().step !== 'do');
  });

  describe('turned on while the plan runs', () => {
    const PLAN = 'LGTM: passed - a good plan\nTHE WHOLE PLAN\nPART: medium | Export\nPART: medium | List';
    const FILES = 'FILES: 1 | src/export/\nFILES: 2 | src/list/\nSHARES: nothing';
    /** The planner gave its plan, and lgtm asked it for the files. */
    async function asked(): Promise<void> {
      await lgtm('start', 'Filter the list', '--handover', 'A cookie was rejected');
      await until(() => task().state.kind === 'running');
      store.record(1, { kind: 'swarm-set', most: 3 });
      expect(orca.newest().told[0]).not.toContain('FILES:');
      orca.says(PLAN);
      await until(() => orca.newest().told.length === 2);
    }
    const planner = () => orca.agents()[0]!;

    test.each([
      ['only the lines that were missing', FILES],
      ['these lines with a result', `LGTM: passed - the files\n${FILES}`],
      ['the whole plan again', `${PLAN}\n${FILES}`],
    ])('the planner is asked once for the files, and then it is a swarm with the first plan: %s', async (_, second) => {
      await asked();
      expect(planner().told[1]).toContain('FILES: 1 | ');
      expect(planner().told[1]).toContain('Your plan stands');
      expect(planner().told[1]).not.toMatch(/whole result again|Cut the work/);
      orca.says(second);
      await until(() => agent(1) && agent(2));
      expect(agent(1)!.told[0]).toContain('THE WHOLE PLAN');
      expect(agent(2)!.told[0]).toContain('THE WHOLE PLAN');
      expect(task().parts.map(({ name }) => name)).toEqual(['Export', 'List']);
      expect(planner().told).toHaveLength(2);
    });

    test.each([
      ['it does not know them', () => orca.says('LGTM: failed - I do not know which files the parts change')],
      ['it asks something', () => orca.says('LGTM: asks - Which folder do you mean?')],
      ['it says nothing about them', () => orca.says('I can not say that.')],
      ['it numbers other parts', () => orca.says(`LGTM: passed - better\nPART: medium | List\nPART: medium | Export\n${FILES}`)],
      ['it ended', () => Object.assign(planner(), { state: 'gone' })],
      ['it ended after a word', () => Object.assign(planner(), { state: 'gone', answer: 'I look' })],
      ['its conversation is full', () => orca.says('Autocompact is thrashing: the context refilled')],
      ['the usage limit comes', () => orca.says("You've hit your session limit · resets 11:59pm")],
    ])('one agent goes on with the first plan when %s', async (_, happens) => {
      await asked();
      happens();
      await until(() => agent(1), 6);
      expect(agent(1)!.told[0]).toContain('THE WHOLE PLAN');
      expect(task().parts.map(({ name }) => name)).toEqual(['Export', 'List']);
      expect(task().swarm!.split).toEqual({ why: 'The plan does not say which files each part changes' });
      expect([working(), task().fails]).toEqual([1, {}]);
      expect(lines().filter((line) => /failed|could not/.test(line))).toEqual([]);
    });

    test('the first plan is kept until the result is saved', async () => {
      const said = vi.spyOn(console, 'error').mockImplementation(() => {});
      onTestFinished(() => said.mockRestore());
      await asked();
      folderFails = true;
      orca.says(`LGTM: passed - the files\n${FILES}`);
      await driver.round();
      expect([said.mock.calls.length > 0, task().step]).toEqual([true, 'plan']);
      folderFails = false;
      await until(() => agent(1) && agent(2));
      expect(agent(1)!.told[0]).toContain('THE WHOLE PLAN');
      expect(planner().told).toHaveLength(2);
    });

    test('the lines count also while a command of the planner still runs', async () => {
      await asked();
      Object.assign(planner(), { state: 'resting', answer: FILES });
      await until(() => agent(1) && agent(2), 6);
      expect(agent(1)!.told[0]).toContain('THE WHOLE PLAN');
    });

    test('a planner that never answers holds nothing up', async () => {
      const clock = vi.spyOn(Date, 'now');
      onTestFinished(() => clock.mockRestore());
      await asked();
      planner().state = 'idle';
      await driver.round();
      expect(task().step).toBe('plan');
      clock.mockReturnValue(Date.now() + 10 * 60_000);
      await until(() => agent(1), 6);
      expect(agent(1)!.told[0]).toContain('THE WHOLE PLAN');
    });

    test('a question that does not reach the planner changes nothing', async () => {
      const { tellAgent } = orca.host;
      const said = vi.spyOn(console, 'error').mockImplementation(() => {});
      onTestFinished(() => { orca.host.tellAgent = tellAgent; said.mockRestore(); });
      orca.host.tellAgent = async () => { throw new Error('no'); };
      await lgtm('start', 'Filter the list', '--handover', 'A cookie was rejected');
      await until(() => task().state.kind === 'running');
      store.record(1, { kind: 'swarm-set', most: 3 });
      orca.says(PLAN);
      await until(() => agent(1), 6);
      expect(agent(1)!.told[0]).toContain('THE WHOLE PLAN');
    });

    test('after a restart the planner sends its whole plan again', async () => {
      await asked();
      restart();
      orca.says(FILES);
      await until(() => planner().told.length === 3);
      expect(planner().told[2]).toContain('Send the whole result again');
      orca.says(`${PLAN}\n${FILES}`);
      await until(() => agent(1) && agent(2));
      expect(agent(1)!.told[0]).toContain('THE WHOLE PLAN');
    });
  });

  test('turned off and on again after the plan: what the plan said still counts', async () => {
    limits.agentsAtOnce = 1;
    await start('3');
    await until(() => task().state.kind === 'running');
    orca.says(planOf(3));
    await driver.round();
    expect([task().step, task().swarm!.split]).toEqual(['do', undefined]);
    store.record(1, { kind: 'swarm-set', most: null });
    store.record(1, { kind: 'swarm-set', most: 3 });
    await until(() => teamOf(task()));
    expect(team().mates).toHaveLength(2);
  });

  test.each([
    ['it has one part', 'PART: medium | Export', true],
    ['a part changes the database', 'PART: high, database | Tables\nPART: medium | List', true],
    ['its parts wait for each other', 'PART: medium | Export\nPART: medium, after 1 | List', true],
    ['the project has no checks', 'PART: medium | Export\nPART: medium | List', false],
  ])('a plan is not asked for its files when no split can come: %s', async (_, parts, hasChecks) => {
    folders = { hasChecks: () => hasChecks };
    restart();
    await start();
    await until(() => task().state.kind === 'running');
    orca.says(`LGTM: passed - a plan\n${parts}`);
    await until(() => agent(1) ?? task().state.kind === 'needs-you');
    expect(orca.agents()[0]!.told).toHaveLength(1);
  });

  test('without --swarm nothing of this happens, and your chat does the work', async () => {
    await lgtm('start', 'Filter the list', '--handover', 'A cookie was rejected');
    await until(() => task().state.kind === 'running');
    expect(orca.newest().told[0]).not.toContain('FILES:');
    orca.says(planOf(3));
    await until(() => task().step === 'do' && task().state.kind === 'running');
    expect([task().swarm, working()]).toEqual([undefined, 0]);
  });
});

describe('the start', () => {
  test('refuses a contest, quick, an odd number and a missing builder', async () => {
    await expect(start('--contest')).rejects.toThrow('Use --swarm or --contest, not both');
    await expect(start('--quick')).rejects.toThrow('Use --swarm or --quick, not both');
    await expect(start('6')).rejects.toThrow('A swarm has from 2 up to 5 agents');
    await expect(start('1')).rejects.toThrow('A swarm has from 2 up to 5 agents');
    hasBuilder = false;
    await expect(start()).rejects.toThrow('In a swarm the agent');
    expect(store.openTasks()).toEqual([]);
  });

  test('says what will happen, and the switch gives the work back to your chat', async () => {
    expect(await start('3')).toContain('It may work as a swarm of up to 3 agents');
    expect(task().loop.steps.find(({ id }) => id === 'do')!.who).toBe('builder');
    store.record(1, { kind: 'swarm-set', most: null });
    expect([task().swarm, task().loop.steps.find(({ id }) => id === 'do')!.who]).toEqual([undefined, 'main']);
  });
});

describe('joining', () => {
  /** Two agents change the same line, and both finish. */
  async function clashed(): Promise<void> {
    await atWork(2);
    finishes(1, 'src/shared.ts', 'one\nEXPORT\nthree\n');
    finishes(2, 'src/shared.ts', 'one\nLIST\nthree\n');
    await until(() => states()[0] === 'clash' && agent(1));
  }

  test('a clash is undone, and an agent solves it in the copy of the task', async () => {
    await clashed();
    expect(git(folderOf(1), 'status', '--porcelain')).toBe('');
    expect(readFileSync(join(folderOf(1), 'src/shared.ts'), 'utf8')).toContain('EXPORT');
    expect(agent(1)!.told[0]).toContain('git merge lgtm/task-1-2');
    expect(() => git(folderOf(1), 'merge', 'lgtm/task-1-2')).toThrow();
    commit(folderOf(1), 'src/shared.ts', 'one\nEXPORT LIST\nthree\n');
    says(1, WORKED);
    await until(() => task().step !== 'do');
    await until(() => team().mates[0]!.cleaned);
    expect(branches()).toEqual(['lgtm/task-1', 'main']);
  });

  test('after two tries that did not solve it the task stops, each work stays on its branch, and what you solve yourself counts', async () => {
    await clashed();
    says(1, WORKED);
    await until(() => lines().some((line) => line.includes('so another one tries it')));
    await until(() => agent(1));
    says(1, 'LGTM: failed - I do not know which one is right');
    await until(() => task().state.kind === 'needs-you');
    expect(task().state).toMatchObject({ why: expect.stringContaining('The work of agent 2 is on the branch lgtm/task-1-2') });
    expect(lines().slice(-1)).toEqual(['Agent 1 did not bring the work of agent 2 together with the rest, so the task stopped']);
    restart();
    await driver.round();
    expect(branches()).toEqual(['lgtm/task-1', 'lgtm/task-1-2', 'main']);

    // You began to solve it and did not commit that yet. lgtm must not take it back.
    expect(() => git(folderOf(1), 'merge', 'lgtm/task-1-2')).toThrow();
    write(folderOf(1), 'src/shared.ts', 'one\nMINE\nthree\n');
    await lgtm('retry', '1');
    await until(() => agent(1));
    expect(readFileSync(join(folderOf(1), 'src/shared.ts'), 'utf8')).toContain('MINE');
    git(folderOf(1), 'add', '-A');
    git(folderOf(1), 'commit', '-qm', 'solved');
    says(1, WORKED);
    await until(() => task().step !== 'do');
  });

  test('files of the first agent that stand in the way are not overwritten', async () => {
    await atWork(2);
    write(folderOf(1), 'src/list/a.ts', 'not in a commit');
    commit(folderOf(2), 'src/list/a.ts');
    says(1, 'LGTM: passed - done\nNOT DONE: src/list/a.ts, it is only mine');
    says(2, WORKED);
    await until(() => states()[0] === 'clash');
    expect(readFileSync(join(folderOf(1), 'src/list/a.ts'), 'utf8')).toBe('not in a commit');
  });

  test('a file that Git ignores is not overwritten either, and the agent that gets the job hears which one it is', async () => {
    commit(project, '.gitignore', '*.local\n');
    await atWork(2);
    write(folderOf(1), 'src/list/seed.local', 'the only copy');
    write(folderOf(2), 'src/list/seed.local', 'of agent 2');
    git(folderOf(2), 'add', '-f', '.');
    finishes(2);
    finishes(1);
    await until(() => states()[0] === 'clash' && agent(1));
    expect(readFileSync(join(folderOf(1), 'src/list/seed.local'), 'utf8')).toBe('the only copy');
    expect(agent(1)!.told[0]).toContain('the merge would overwrite them: src/list/seed.local');
  });

  test('what the agent of a clash had to leave out reaches you', async () => {
    await clashed();
    git(folderOf(1), 'merge', '-q', '-X', 'ours', 'lgtm/task-1-2');
    says(1, 'LGTM: passed - merged\nNOT DONE: 2 | the sorting of the list is gone');
    await until(() => task().step !== 'do');
    expect(task().notDone).toEqual([{ text: 'the sorting of the list is gone', part: 'p2' }]);
  });

  test('a merge that the agent of a clash leaves open sends no other branch to an agent', async () => {
    await atWork(3);
    finishes(1, 'src/shared.ts', 'one\nEXPORT\nthree\n');
    finishes(2, 'src/shared.ts', 'one\nLIST\nthree\n');
    await until(() => states()[0] === 'clash' && agent(1));
    finishes(3);
    await until(() => states()[1] === 'finished');
    expect(() => git(folderOf(1), 'merge', 'lgtm/task-1-2')).toThrow();
    const first = agent(1);
    says(1, 'LGTM: failed - no idea');
    await until(() => agent(1) && agent(1) !== first);
    expect(states()).toEqual(['clash', 'finished']);
    write(folderOf(1), 'src/shared.ts', 'one\nEXPORT LIST\nthree\n');
    git(folderOf(1), 'add', '-A');
    git(folderOf(1), 'commit', '-qm', 'solved');
    says(1, WORKED);
    await until(() => task().step !== 'do');
    expect([states(), inBranch('src/mail/a.ts')]).toEqual([['joined', 'joined'], true]);
  });

  /** Agent 2 adds a package that its own file needs. */
  async function withPackage(): Promise<void> {
    const lock = (own: object, all: object) => JSON.stringify({ name: 'api', version: '1.0.0', lockfileVersion: 3, requires: true, packages: { '': { name: 'api', version: '1.0.0', ...own }, ...all } });
    write(project, 'dep/package.json', '{"name":"dep","version":"1.0.0"}');
    write(project, 'dep/index.js', 'module.exports = 1');
    write(project, '.gitignore', 'node_modules\n');
    write(project, 'src/list/package.json', '{"name":"api","version":"1.0.0"}');
    commit(project, 'src/list/package-lock.json', lock({}, {}));
    await atWork(2);
    write(folderOf(2), 'src/list/package.json', '{"name":"api","version":"1.0.0","dependencies":{"dep":"file:../../dep"}}');
    write(folderOf(2), 'src/list/package-lock.json', lock({ dependencies: { dep: 'file:../../dep' } }, { '../../dep': { version: '1.0.0' }, 'node_modules/dep': { resolved: '../../dep', link: true } }));
    commit(folderOf(2), 'src/list/use.js', 'require("dep")');
  }
  const usesPackage = () => execFileSync(process.execPath, ['src/list/use.js'], { cwd: folderOf(1), stdio: 'pipe' });

  test('packages that another agent added are there for the checks', async () => {
    await withPackage();
    finishes(1);
    says(2, WORKED);
    await until(() => task().step !== 'do');
    expect(usesPackage).not.toThrow();
  });

  test('they are there too when an agent had to solve a clash', async () => {
    await withPackage();
    finishes(1, 'src/shared.ts', 'one\nEXPORT\nthree\n');
    finishes(2, 'src/shared.ts', 'one\nLIST\nthree\n');
    await until(() => states()[0] === 'clash' && agent(1));
    expect(() => git(folderOf(1), 'merge', 'lgtm/task-1-2')).toThrow();
    commit(folderOf(1), 'src/shared.ts', 'one\nEXPORT LIST\nthree\n');
    says(1, WORKED);
    await until(() => task().step !== 'do');
    expect(usesPackage).not.toThrow();
    expect(states()).toEqual(['joined']);
  });

  test('packages that can not be installed do not stop the task: the history says why, and the checks send it to an agent', async () => {
    const clock = vi.spyOn(Date, 'now');
    onTestFinished(() => clock.mockRestore());
    await atWork(2);
    finishes(1);
    finishes(2, 'src/list/package-lock.json', 'no lock file');
    const now = Date.now();
    checksPass = false;
    for (let i = 0; i < 20 && !team().over; i++) {
      clock.mockReturnValue(now + i * 600_000);
      await driver.round();
    }
    const told = store.history(1).filter(({ what }) => what.includes('the work of agent 2'));
    expect(told).toMatchObject([{ what: 'lgtm joined the work of agent 2, but could not install the packages', why: expect.stringMatching(/src\/list\/package-lock\.json.*npm/s) }]);
    expect([states(), inBranch('src/list/package-lock.json')]).toEqual([['joined'], true]);
    await until(() => task().step === 'do' && agent(1));
    checksPass = true;
    says(1, WORKED);
    await until(() => task().step !== 'do');
  });

  test('an install that fails only for a moment is tried again, and nobody hears of it', async () => {
    const clock = vi.spyOn(Date, 'now');
    onTestFinished(() => clock.mockRestore());
    let tries = 0;
    folders = { install: async () => { if (++tries < 5) throw new Error('no network'); } };
    restart();
    await atWork(2);
    finishes(1);
    finishes(2);
    const now = Date.now();
    for (let i = 0; i < 12 && task().step === 'do'; i++) {
      clock.mockReturnValue(now + i * 600_000);
      await driver.round();
    }
    expect([tries, task().step]).toEqual([5, 'check']);
    expect(lines().filter((line) => line.includes('the work of agent 2'))).toEqual(['lgtm joined the work of agent 2']);
  });

  test('never into another branch that is open in the folder of the task', async () => {
    vi.spyOn(Date, 'now');
    await atWork(2);
    finishes(1);
    finishes(2);
    git(folderOf(1), 'switch', '-qc', 'other');
    const now = Date.now();
    for (let i = 0; i < 12 && task().state.kind !== 'needs-you'; i++) {
      vi.mocked(Date.now).mockReturnValue(now + i * 600_000);
      await driver.round();
    }
    vi.mocked(Date.now).mockRestore();
    expect(task().state).toMatchObject({ kind: 'needs-you', why: expect.stringContaining('is on the branch other') });
    expect(git(folderOf(1), 'log', '--merges', '--format=%s')).toBe('');
    git(folderOf(1), 'switch', '-q', 'lgtm/task-1');
    await lgtm('retry', '1');
    await until(() => task().step !== 'do');
    expect(inBranch('src/list/a.ts')).toBe(true);
  });

  test('lgtm stops in the middle of its own merge and joins it after that', async () => {
    await atWork(2);
    finishes(1);
    finishes(2);
    await until(() => states()[0] === 'finished' && task().state.kind === 'ready');
    try { git(folderOf(1), 'merge', '--no-ff', '--no-commit', team().mates[0]!.tip!); } catch { /* a clash stops it too */ }
    writeFileSync(join(git(folderOf(1), 'rev-parse', '--absolute-git-dir'), 'lgtm-joins'), '');
    restart();
    await until(() => task().step !== 'do');
    expect(inBranch('src/list/a.ts')).toBe(true);
  });

  test('a clean merge whose checks fail goes back to one agent', async () => {
    await atWork(2);
    checksPass = false;
    finishes(1);
    finishes(2);
    await until(() => task().step === 'do' && agent(1) && team().over);
    await driver.round();
    expect(working()).toBe(1);
    expect(agent(1)!.told[0]).not.toContain('you are agent 1');
    checksPass = true;
    says(1, WORKED);
    await until(() => task().step !== 'do');
  });
});

describe('an agent that does not finish', () => {
  test('leaves its parts to the first one, and its commits stay when they are not in the result', async () => {
    await atWork(3);
    commit(folderOf(2), 'src/list/half.ts');
    says(2, 'LGTM: failed - the page is gone');
    finishes(3);
    finishes(1);
    await until(doesTheRest);
    expect(agent(1)!.told[0]).toContain('lgtm/task-1-2');
    commit(folderOf(1), 'src/list/b.ts');
    says(1, WORKED);
    await until(() => task().step !== 'do');
    expect(['src/export/a.ts', 'src/list/b.ts', 'src/mail/a.ts', 'src/list/half.ts'].map(inBranch)).toEqual([true, true, true, false]);
    await until(() => team().mates.every(({ cleaned }) => cleaned));
    expect(branches()).toEqual(['lgtm/task-1', 'lgtm/task-1-2', 'main']);
    expect(team().mates[0]!.cleaned!.kept).toContain('lgtm/task-1-2 was kept');
  });

  test('crashes once and is started again, and crashes twice and is replaced by the first one', async () => {
    await atWork(2);
    Object.assign(agent(2)!, { state: 'gone' });
    await until(() => states()[0] === 'paused');
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
    await until(() => agent(2));
    Object.assign(agent(2)!, { state: 'gone' });
    await until(() => states()[0] === 'failed');
    vi.mocked(Date.now).mockRestore();
    finishes(1);
    await until(doesTheRest);
  });

  test('can not get its copy, so the first one does its parts', async () => {
    folders = { makeCopy: async () => { throw new Error('The disk is full'); } };
    restart();
    await planned(2);
    await until(() => states()[0] === 'failed');
    expect(team().mates[0]!.state).toMatchObject({ why: expect.stringContaining('The disk is full') });
    finishes(1);
    await until(doesTheRest);
    commit(folderOf(1), 'src/list/b.ts');
    says(1, WORKED);
    await until(() => task().step !== 'do');
  });

  test('loses its folder, so the first one does its parts, and its branch stays with its commits', async () => {
    await atWork(3);
    commit(folderOf(2), 'src/list/half.ts');
    for (const number of [2, 3]) rmSync(folderOf(number), { recursive: true, force: true });
    says(2, WORKED);
    await until(() => states().every((state) => state === 'failed'));
    await until(() => working() === 1);
    expect(lines().filter((line) => line.startsWith('Agent 2 stopped'))).toHaveLength(1);
    finishes(1);
    await until(doesTheRest);
    commit(folderOf(1), 'src/list/b.ts');
    says(1, WORKED);
    await until(() => task().step !== 'do' && team().mates.every(({ cleaned }) => cleaned));
    expect(branches()).toEqual(['lgtm/task-1', 'lgtm/task-1-2', 'main']);
  });

  test('loses its folder before it begins', async () => {
    limits.agentsAtOnce = 2;
    await planned(2);
    await until(() => team().mates[0]!.placeReady);
    store.record(1, { kind: 'mate', mate: 2, event: { kind: 'limit-hit', run: (team().mates[0]!.state as { run: number }).run, until: Date.now() } });
    rmSync(folderOf(2), { recursive: true, force: true });
    await until(() => states()[0] === 'failed', 3);
  });

  test('asks you, and only that one waits for your answer', async () => {
    await atWork(3);
    says(2, 'LGTM: asks - Which order?');
    await until(() => lines().some((line) => line.startsWith('Agent 2 asks you')));
    expect(task().state.kind).toBe('running');
    finishes(1);
    finishes(3);
    await driver.round();
    await driver.round();
    restart();
    await driver.round();
    expect([task().step, states()]).toEqual(['do', ['running', 'joined']]);
    await lgtm('decide', '1', 'By name', '--answer', '1');
    await until(() => agent(2)!.told.some((text) => text.includes('By name')));
    finishes(2);
    await until(() => task().step !== 'do');
  });

  test('runs into the usage limit, waits for it and goes on, also after a restart', async () => {
    await atWork(2);
    const spy = vi.spyOn(Date, 'now');
    says(2, "You've hit your session limit · resets 11:59pm");
    await until(() => states()[0] === 'paused');
    finishes(1);
    await driver.round();
    await driver.round();
    expect(task().step).toBe('do');
    restart();
    spy.mockReturnValue(Date.now() + 26 * 3_600_000);
    await until(() => agent(2));
    spy.mockRestore();
    finishes(2);
    await until(() => task().step !== 'do');
  });

  test('when the first one fails, the finished work of the others still counts', async () => {
    await atWork(2);
    finishes(2);
    says(1, 'LGTM: failed - the types are wrong');
    await until(() => task().state.kind !== 'running' || (task().state.kind === 'running' && lines().some((line) => line.includes('failed'))));
    await until(() => agent(1) || task().state.kind === 'needs-you');
    if (task().state.kind === 'needs-you') await lgtm('retry', '1');
    await until(() => agent(1));
    expect(states()).toEqual(['finished']);
    finishes(1);
    await until(() => task().step !== 'do');
    expect([inBranch('src/export/a.ts'), inBranch('src/list/a.ts')]).toEqual([true, true]);
  });
});

describe('the limits', () => {
  test('one free place: the agents work one after the other, and no second copy is made before its turn', async () => {
    limits.agentsAtOnce = 1;
    await planned(3);
    await until(() => agent(1));
    for (let i = 0; i < 3; i++) await driver.round();
    expect([working(), existsSync(folderOf(2))]).toEqual([1, false]);
    finishes(1);
    await until(() => agent(2));
    expect(working()).toBe(1);
    finishes(2);
    await until(() => agent(3));
    expect(working()).toBe(1);
    finishes(3);
    await until(() => task().step !== 'do');
  });

  test('another task gets its turn before the swarm takes one more place', async () => {
    limits.agentsAtOnce = 2;
    await planned(3);
    await until(() => agent(1) && working() === 2);
    await lgtm('start', 'Other', '--handover', 'Nothing was rejected');
    await driver.round();
    await driver.round();
    expect(store.task(2).state.kind).toBe('ready');
    finishes(states()[0] === 'running' ? 2 : 3);
    await until(() => store.task(2).state.kind === 'running');
    expect(working()).toBe(2);
    expect(states()[1]).toBe('ready');
  });

  test('two swarms with two places do not wait for each other for ever', async () => {
    limits.agentsAtOnce = 2;
    await start();
    await startAs('Sort the list');
    for (let i = 0; i < 120 && [1, 2].some((id) => task(id).step === 'plan' || task(id).step === 'do'); i++) {
      await driver.round();
      for (const one of orca.agents()) {
        if (one.closed || one.state !== 'working') continue;
        if (!one.title.includes('Do')) Object.assign(one, { state: 'idle', answer: planOf(3) });
        else {
          commit(one.folder, `src/${one.title.replace(/\W+/g, '-')}.ts`);
          Object.assign(one, { state: 'idle', answer: WORKED });
        }
      }
      expect(working()).toBeLessThanOrEqual(2);
    }
    expect([task(1).step, task(2).step]).not.toContain('do');
  });

  test('the limit of tokens stops what did not begin yet, and then the task', async () => {
    limits.agentsAtOnce = 2;
    await planned(3);
    await until(() => working() === 2);
    over = { used: 10, limit: 5 };
    finishes(1);
    finishes(2);
    await until(() => task().state.kind === 'needs-you');
    expect(states()[1]).toBe('ready');
    expect(agent(3)).toBeUndefined();
    over = null;
    await lgtm('retry', '1');
    await until(() => agent(3));
    finishes(3);
    await until(() => task().step !== 'do');
  });
});

describe('a restart', () => {
  test('at each round of a swarm of three changes nothing in the end', async () => {
    await start();
    for (let i = 0; i < 60 && ['plan', 'do'].includes(task().step); i++) {
      await driver.round();
      restart();
      for (const one of orca.agents()) {
        if (one.closed || one.state !== 'working') continue;
        if (!one.title.includes('Do')) Object.assign(one, { state: 'idle', answer: planOf(3) });
        else {
          commit(one.folder, `src/${one.title.replace(/\W+/g, '-')}.ts`);
          Object.assign(one, { state: 'idle', answer: WORKED });
        }
      }
    }
    expect(task().step).not.toBe('do');
    expect(orca.agents().filter(({ title }) => title.includes('Do'))).toHaveLength(3);
    for (let i = 0; i < 4; i++) { restart(); await driver.round(); }
    expect(branches()).toEqual(['lgtm/task-1', 'main']);
  });
});

describe('the end of the task', () => {
  test('abandoned in the middle: every agent stops, copies without unsaved work go, and a branch with work stays', async () => {
    await atWork(3);
    commit(folderOf(2), 'src/list/half.ts');
    await lgtm('abandon', '1', '--why', 'enough');
    expect(working()).toBe(0);
    await until(() => team().mates.every(({ cleaned }) => cleaned));
    expect(branches()).toEqual(['lgtm/task-1', 'lgtm/task-1-2', 'main']);
    expect([2, 3].map((number) => existsSync(folderOf(number)))).toEqual([false, false]);
    expect(await removal.removal(1)).toMatchObject({ copy: { own: [] }, otherBranches: ['lgtm/task-1-2'] });
  });

  test('abandoned, and lgtm stops before it cleaned up: the next one does it', async () => {
    await atWork(2);
    await lgtm('abandon', '1', '--why', 'enough');
    restart();
    await until(() => team().mates.every(({ cleaned }) => cleaned));
    expect(branches()).toEqual(['lgtm/task-1', 'main']);
  });

  test('unsaved work in an extra copy stays, and removing the task is refused until it is gone', async () => {
    await atWork(2);
    write(folderOf(2), 'src/list/new.ts');
    await lgtm('abandon', '1', '--why', 'enough');
    await until(() => team().mates[0]!.cleaned);
    expect(team().mates[0]!.cleaned!.kept).toContain('src/list/new.ts');
    await expect(removal.removal(1)).rejects.toThrow('has unsaved work: src/list/new.ts');
    commit(folderOf(2), 'src/list/new.ts');
    await driver.round();
    const seen = await removal.removal(1);
    expect(seen.others).toEqual([{ folder: folderOf(2), own: [] }]);
    const folder = folderOf(2);
    await removal.remove(1, { lines: seen.lines, comments: seen.comments, pictures: 0, files: 0, copy: seen.copy, others: seen.others!, after: [] });
    expect(existsSync(folder)).toBe(false);
    expect(branches()).toContain('lgtm/task-1-2');
  });

  test('a linked folder in an extra copy is never followed', async () => {
    write(project, '.gitignore', 'linked/\nlinked\n');
    git(project, 'add', '-A');
    git(project, 'commit', '-qm', 'ignore');
    const real = join(home, 'real');
    write(real, 'mine.txt');
    await atWork(2);
    symlinkSync(real, join(folderOf(2), 'linked'), 'junction');
    finishes(1);
    finishes(2);
    await until(() => team().mates[0]!.cleaned);
    expect([existsSync(folderOf(2)), readFileSync(join(real, 'mine.txt'), 'utf8')]).toEqual([false, 'mine.txt']);
  });
});

test('files outside the list of a part are kept with the result, and block nothing', async () => {
  await atWork(2);
  commit(folderOf(2), 'README.md');
  finishes(2);
  finishes(1);
  await until(() => task().step !== 'do');
  expect(team().mates[0]!.done!.outside).toEqual(['README.md']);
  expect(team().did[0]!.outside).toEqual([]);
});

test('in a loop only the first round is a swarm, and the next one fixes the joined work with one agent', async () => {
  await atWork(3, '--loop', '5');
  const first = [1, 2, 3].map((number) => agent(number)!);
  checksPass = false;
  for (const number of [3, 1, 2]) finishes(number);
  await until(() => task().rounds?.length === 1);
  await until(() => agent(1) && !first.includes(agent(1)!));
  for (let i = 0; i < 4; i++) await driver.round();
  expect([task().step, working()]).toEqual(['do', 1]);
  expect(agent(1)!.told[0]).toContain('Tests');
  expect(agent(1)!.told[0]).not.toContain('you are agent 1');
  for (const name of ['export', 'list', 'mail']) expect(inBranch(`src/${name}/a.ts`)).toBe(true);
});

/** The same numbers each time for a seed, from 0 to 1. */
function dice(seed: number): () => number {
  let now = seed * 7919 + 1;
  return () => (now = (now * 48_271) % 2_147_483_647) / 2_147_483_647;
}

describe('agents that do anything in any order', () => {
  test.each([[6, 8], [8, 2]])('two swarms come to an end and lose no commit, with the seed %i and %i places', async (seed, places) => {
    const roll = dice(seed);
    let clock = new Date(2027, 0, 4, 9).getTime();
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => clock);
    onTestFinished(() => spy.mockRestore());
    limits.agentsAtOnce = places;
    await start();
    await startAs('Sort the list');
    const made: string[] = [];
    let count = 0;
    let most = 0;
    const makes = (folder: string, file: string, text = file) => {
      commit(folder, file, text);
      made.push(git(folder, 'rev-parse', 'HEAD'));
    };
    /** What an agent does after it got its job. */
    const does = ({ folder, told }: { folder: string; told: string[] }): { state: 'idle' | 'gone'; answer?: string } => {
      const luck = roll();
      const branch = /Run "git merge (\S+)"/.exec(told[0]!)?.[1];
      if (branch && luck < 0.75) {
        try {
          git(folder, 'merge', branch);
        } catch {
          commit(folder, 'src/shared.ts', `solved ${++count}\n`);
        }
        return { state: 'idle', answer: WORKED };
      }
      if (luck < 0.55) {
        if (roll() < 0.3) makes(folder, 'src/shared.ts', `line ${++count}\n`);
        else makes(folder, `src/f${++count}.ts`);
        return { state: 'idle', answer: WORKED };
      }
      if (luck < 0.65) {
        makes(folder, `src/half${++count}.ts`);
        return { state: 'idle', answer: 'LGTM: failed - no' };
      }
      if (luck < 0.75) return { state: 'gone' };
      return { state: 'idle', answer: luck < 0.9 ? `LGTM: asks - Question ${++count}?` : "You've hit your session limit · resets 11:59pm" };
    };
    const isBusy = () => [1, 2].some((id) => ['plan', 'do'].includes(task(id).step));
    for (let i = 0; i < 100 && isBusy(); i++) {
      clock += 20_000;
      await driver.round();
      if (roll() < 0.15) restart();
      most = Math.max(most, orca.agents().filter(({ closed, state }) => !closed && state === 'working').length);
      for (const id of [1, 2]) {
        if (task(id).state.kind === 'needs-you') await lgtm('retry', String(id));
        for (const { number } of openQuestionsOf(task(id))) if (roll() < 0.5) await lgtm('decide', String(id), `Answer ${number}`, '--answer', String(number));
      }
      for (const one of orca.agents()) {
        if (one.closed || one.state !== 'working' || roll() < 0.4) continue;
        Object.assign(one, one.title.includes('Do') ? does(one) : { state: 'idle', answer: planOf(3) });
      }
      if (roll() < 0.1) clock += 26 * 3_600_000;
    }
    expect(isBusy()).toBe(false);
    expect(made.filter((one) => !git(project, 'for-each-ref', '--contains', one, 'refs/heads'))).toEqual([]);
    expect(most).toBeLessThanOrEqual(places);
  }, 120_000);
});

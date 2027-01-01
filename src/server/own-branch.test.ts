import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { NOTHING_KNOWN } from '../core/brief.ts';
import { landingOf, quick, withMerge } from '../core/loop.ts';
import { FIRST_MODELS } from '../core/models.ts';
import type { Evidence } from '../core/proof.ts';
import { READY_MADE } from '../core/ready-made.ts';
import { makeCopy, samePath, targetOf } from '../folders/copy.ts';
import { baseOf, putTogether, startOf } from '../folders/merge.ts';
import type { Place } from '../core/place.ts';
import { choosePlace } from '../folders/place.ts';
import { commitOf, versionOf } from '../folders/snapshot.ts';
import { fakeHost } from '../host/fake.ts';
import type { Github } from '../host/github.ts';
import { addReadyMadeTeams, readSettings } from '../store/files.ts';
import { openStore, type Store } from '../store/store.ts';
import { createCommands } from './commands.ts';
import { createDriver } from './driver.ts';
import { fakeSwarmFolders } from './fake-swarm.ts';
import { createFacts } from './facts.ts';
import { createLandings } from './landings.ts';
import { createModels } from './models.ts';
import { createPost } from './post.ts';
import { createProjects } from './projects.ts';
import { createQueue } from './queue.ts';
import { createStartFrom } from './start-from.ts';

/** Your project has an origin, main, and the branch "feature" open in your folder. Only the agents, the checks and GitHub are not real. */
let home: string;
let project: string;
let server: string;
let store: Store;
let round: () => Promise<void>;
let lgtmIn: (folder: string, ...args: string[]) => Promise<string>;
let atOnce: number;

const git = (folder: string, ...args: string[]) => execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const at = (name: string) => git(project, 'rev-parse', name);
function commit(folder: string, file: string, text = file): string {
  writeFileSync(join(folder, file), text);
  git(folder, 'add', file);
  git(folder, 'commit', '-qm', file);
  return git(folder, 'rev-parse', 'HEAD');
}
const HANDOVER = 'A cookie was rejected, because links must work for others';
const start = (title: string, ...more: string[]) => lgtmIn(project, 'start', title, '--quick', '--handover', HANDOVER, ...more);
const setting = (text: string) => writeFileSync(join(home, 'settings.yaml'), text);
const known = () => (existsSync(join(home, 'projects')) ? readdirSync(join(home, 'projects')) : []);

/** The worker commits one file in the task's folder, the checks pass, and you say yes. lgtm is left before its own steps. */
async function workAndApprove(id: number, file: string, text = file): Promise<void> {
  await round();
  await round();
  commit(store.task(id).place.folder, file, text);
  store.record(id, { kind: 'passed', run: store.task(id).runs, why: '', proof: [], notDone: [] });
  await round();
  store.record(id, { kind: 'approved', parts: [], commit: at(`lgtm/task-${id}`) });
}

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-own-branch-'));
  [project, server] = [join(home, 'shop'), join(home, 'server.git')];
  mkdirSync(project);
  git(project, 'init', '-qb', 'main');
  for (const [name, value] of [['user.name', 't'], ['user.email', 't@example.com'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']] as const) git(project, 'config', name, value);
  commit(project, 'page.txt', 'first\n');
  git(home, 'clone', '-q', '--bare', project, server);
  git(project, 'remote', 'add', 'origin', server);
  git(project, 'switch', '-qc', 'feature');
  commit(project, 'feature.txt');
  addReadyMadeTeams(home);

  atOnce = 3;
  const limits = { agentsAtOnce: 2, openTasksPerProject: () => atOnce };
  const projects = createProjects(home, () => store.openTasks(), () => readSettings(home));
  store = openStore(join(home, 'lgtm.db'), { limits, secretsOf: () => ['s3cret'] });
  const orca = fakeHost();
  orca.opens('t');
  const post = createPost({ store, runs: orca.runs });
  const folderOf = (id: string) => projects.get(id).folder;
  const landings = createLandings({ folderOf, repositoryIn: () => null, checksOf: () => [], github: {} as Github });
  const models = createModels({ task: store.task, list: () => FIRST_MODELS, inFile: () => null, newestCommit: async () => null, foundIn: async () => [] });
  const passes = (run: number): Evidence => ({ run, at: 0, version: 'v1', steady: true, checks: [], shows: [] });
  const place = (task: { id: number; projectFolder: string }, also: { place: Place }[] = []) => choosePlace(task, [...store.openTasks(), ...also], async () => true);
  const queue = createQueue({ store, limits, folderOf, choosePlace: place, oneAtATime: (work) => work() });
  const driver = createDriver({ swarm: fakeSwarmFolders(),
    store, host: orca.host, chats: orca.chats, post, limits, letIn: queue.letIn, proofOf: () => 'C:/proof', factsOf: createFacts(() => ({ name: 'Shop', folder: 'C:/shop' })), isInstalled: () => true, knownFor: () => NOTHING_KNOWN, testsOf: async () => null, leftOut: async () => [], models,
    async makePlace(task) {
      const folder = folderOf(task.project);
      if (task.place.kind === 'copy') await makeCopy(folder, task.place, 'leave', async () => store.beginAt(task.id, await startOf(folder, await targetOf(folder, task), landingOf(task.loop))));
    },
    versionOf, commitOf, baseOf: async (folder, base, task) => baseOf(folder, base, await targetOf(folder, task)), check: async (_, run) => passes(run),
    async testTogether(task, approved, run) {
      const together = await putTogether(folderOf(task.project), approved, `Merge ${task.title}`, 'leave', await landings.targetFor(task));
      return together.state === 'ready' ? { state: 'tested', into: together.into, commit: together.commit, evidence: passes(run) } : together;
    },
    merge: landings.land, origin: landings, tokens: { over: async () => null, limitOf: () => null },
  });
  round = driver.round;
  const command = createCommands({
    home, store, post, limits, stopWork: driver.stop, versionOf, leftOut: async () => [], removeCopy: async () => {}, choosePlace: place, models, tokens: { limitOf: () => null },
    startFrom: createStartFrom({ task: store.task, folderOf }), targetOf: (task) => targetOf(folderOf(task.project), task), findProject: projects.find,
    knownFor: () => NOTHING_KNOWN, askAdviser: store.task, isInstalled: () => true, readTasks: () => '',
  });
  lgtmIn = (cwd, ...args) => command({ args, cwd, terminal: 't', claude: orca.pidIn('t') });
});
afterEach(() => store.close());

test('the attempts of a contest get copies and ports of their own, and begin at one commit, also when main moves in between', async () => {
  atOnce = 1;
  await start('First');
  const begun = at('feature');
  await lgtmIn(project, 'start', 'Filter', '--contest', '--handover', HANDOVER);
  // The first attempt asked already where to begin, and the second one comes only now.
  store.beginAt(2, begun);
  commit(project, 'newer.txt');
  await lgtmIn(project, 'abandon', '1', '--why', 'no');
  await round();
  await round();
  const places = [2, 3].map((id) => store.task(id).place);
  expect(places.map((one) => one.kind === 'copy' && one.firstPort)).toEqual([4600, 4610]);
  for (const { folder } of places) expect(git(folder, 'rev-parse', 'HEAD')).toBe(begun);
  expect(at('feature')).not.toBe(begun);
});

test('a task from a feature branch begins with its code and ends in it. Main and the unsaved work in your folder stay as they are', async () => {
  const [main, feature, remote] = [at('main'), at('feature'), git(server, 'for-each-ref')];
  writeFileSync(join(project, 'page.txt'), 'unsaved\n');
  const said = await start('Filter', '--leave');
  expect(said).toContain('Merges into feature.');
  expect(said).toContain('Not in this task, because it is in no commit: page.txt.');
  await workAndApprove(1, 'work.txt');
  const { place, base } = store.task(1);
  expect(place.kind).toBe('copy');
  expect(samePath(place.folder, `${project}.worktrees/task-1`)).toBe(true);
  expect(base).toBe(feature);
  expect(['feature.txt', 'page.txt'].map((file) => readFileSync(join(place.folder, file), 'utf8'))).toEqual(['feature.txt', 'first\n']);

  await round();
  expect(store.task(1).state.kind).toBe('done');
  expect(store.history(1).at(-1)!.why).toContain('The work is in feature on this computer');
  expect([at('feature^1'), at('feature^2')]).toEqual([feature, at('lgtm/task-1')]);
  expect([at('main'), git(server, 'for-each-ref')]).toEqual([main, remote]);
  expect(readFileSync(join(project, 'page.txt'), 'utf8')).toBe('unsaved\n');
  expect([git(project, 'branch', '--show-current'), git(project, 'status', '--porcelain')]).toEqual(['feature', 'M page.txt']);
});

test('a folder with uncommitted changes stops the start before anything is written, and names both ways on', async () => {
  writeFileSync(join(project, 'page.txt'), 'unsaved\n');
  writeFileSync(join(project, 'staged.txt'), 'x');
  git(project, 'add', 'staged.txt');
  for (let i = 10; i < 20; i++) writeFileSync(join(project, `new ${i}.txt`), 'x');
  const error = await start('Filter').catch((one: Error) => one);
  expect(error).toBeInstanceOf(Error);
  for (const words of ['page.txt', 'staged.txt', 'new 10.txt', ', and 4 more', 'Commit them first', '--leave']) expect((error as Error).message).toContain(words);
  expect([store.openTasks(), known()]).toEqual([[], []]);
});

test('a new task never begins on a branch that is there already, as after you went back to an older backup', async () => {
  git(project, 'branch', 'lgtm/task-4', 'main');
  expect(await start('Filter')).toContain('Task 5 started');
  await round();
  expect(at('lgtm/task-5')).toBe(at('feature'));
});

test('a file that Git ignores does not stop the start', async () => {
  commit(project, '.gitignore', 'own.json\n');
  writeFileSync(join(project, 'own.json'), 'mine');
  expect(await start('Filter')).toContain('Task 1 started');
});

test('--into chooses another branch, which must be on this computer and not belong to a task', async () => {
  git(project, 'branch', 'release', 'main');
  expect(await start('Fix', '--into', 'release')).toContain('Merges into release.');
  await round();
  expect(at('lgtm/task-1')).toBe(at('release'));
  await expect(start('Other', '--into', 'relaese')).rejects.toThrow('There is no branch "relaese" with a commit on this computer. Say another one with --into name: feature, main, release');
  // Windows finds this one too, and Git would then move a branch that no folder has open.
  await expect(start('Other', '--into', 'Release')).rejects.toThrow('There is no branch "Release"');
  await expect(start('Other', '--into', 'lgtm/task-1')).rejects.toThrow('lgtm/task-1 is the branch of a task');
  expect(store.openTasks()).toHaveLength(1);
});

test('main is the target of a folder on main and of one without a branch, and the task keeps its name', async () => {
  git(project, 'switch', '-q', '--detach');
  expect(await start('One')).toContain('Merges into main.');
  git(project, 'switch', '-q', 'main');
  expect(await start('Two')).toContain('Merges into main.');
  expect(await start('Three', '--into', 'main')).toContain('Merges into main.');
  expect(store.openTasks().map(({ target }) => target)).toEqual(['main', 'main', 'main']);
});

test('when another branch becomes the main one while a task runs, the task still ends in the branch that it started from', async () => {
  await start('Fix', '--into', 'main');
  await workAndApprove(1, 'fix.txt');
  git(project, 'update-ref', 'refs/remotes/origin/develop', 'feature');
  git(project, 'remote', 'set-head', 'origin', 'develop');
  await round();
  expect(store.task(1).state.kind).toBe('done');
  expect(at('main^2')).toBe(at('lgtm/task-1'));
});

test('a task for main stops when main was renamed, and its work never ends in the branch that is open instead', async () => {
  git(project, 'remote', 'remove', 'origin');
  const feature = at('feature');
  await start('Fix', '--into', 'main');
  await workAndApprove(1, 'fix.txt');
  git(project, 'branch', '-qm', 'main', 'trunk');
  await round();
  expect(store.task(1).state).toMatchObject({ kind: 'needs-you', why: expect.stringContaining('There is no branch main on this computer any more') });
  expect(at('feature')).toBe(feature);
});

test('work for main is not pushed when origin has another main branch by now, and it goes on once you say that main is the one', async () => {
  setting('merge: push\n');
  await start('Fix', '--into', 'main');
  await workAndApprove(1, 'fix.txt');
  const remote = git(server, 'for-each-ref');
  git(project, 'update-ref', 'refs/remotes/origin/develop', 'feature');
  git(project, 'remote', 'set-head', 'origin', 'develop');
  await round();
  expect(store.task(1).state).toMatchObject({ kind: 'needs-you', why: expect.stringContaining('This task goes to main at origin, but develop counts as the main branch there now') });
  expect(git(server, 'for-each-ref')).toBe(remote);
  git(project, 'remote', 'set-head', 'origin', 'main');
  await lgtmIn(project, 'retry', '1');
  await round();
  expect(store.task(1).state.kind).toBe('done');
  expect(git(server, 'rev-parse', 'main^2')).toBe(at('lgtm/task-1'));
});

test('a main branch that is only at origin can be the target, also from the copy of a task that has it', async () => {
  git(project, 'fetch', '-q', 'origin');
  git(project, 'remote', 'set-head', 'origin', 'main');
  git(project, 'branch', '-qD', 'main');
  git(project, 'switch', '-q', '--detach');
  expect(await start('Fix')).toContain('Merges into main.');
  await round();
  expect(await lgtmIn(store.task(1).place.folder, 'start', 'More', '--handover', HANDOVER)).toContain('Merges into main.');
});

test('from the copy of a task, new work goes where that task goes, and never into its branch', async () => {
  await start('Filter');
  await start('Fix', '--into', 'main');
  await round();
  const from = (id: number, title: string) => lgtmIn(store.task(id).place.folder, 'start', title, '--handover', HANDOVER);
  expect(await from(1, 'Rest of the filter')).toContain('Merges into feature.');
  expect(store.task(3).target).toBe('feature');
  await lgtmIn(project, 'abandon', '3', '--why', 'enough');
  expect(await from(2, 'Rest of the fix')).toContain('Merges into main.');
  await lgtmIn(project, 'abandon', '4', '--why', 'enough');
  git(project, 'switch', '-qc', 'lgtm/task-99');
  await expect(start('Lost')).rejects.toThrow('a task that lgtm does not know');
  expect(await start('Found', '--into', 'feature')).toContain('Merges into feature.');
});

test('a branch with an absurd number does not use up the numbers, and a usual one does', async () => {
  for (const number of ['41', '9007199254740991', '99999999999999999999']) git(project, 'branch', `lgtm/task-${number}`, 'main');
  await start('Filter');
  await start('Fix');
  expect(store.openTasks().map(({ id }) => id)).toEqual([42, 43]);
});

test.each(['push', 'branch', 'pull-request'])('with the setting "%s" nothing of a feature branch is pushed, and the start says so', async (merge) => {
  setting(`merge: ${merge}\n`);
  const [main, remote] = [at('main'), git(server, 'for-each-ref')];
  expect(await start('Filter')).toContain('feature is not the main branch, so lgtm merges this task on this computer and pushes nothing');
  await workAndApprove(1, 'work.txt');
  await round();
  expect(store.task(1).state.kind).toBe('done');
  expect([at('feature^2'), at('main'), git(server, 'for-each-ref')]).toEqual([at('lgtm/task-1'), main, remote]);
  expect(landingOf(store.task(1).loop)).toEqual({ kind: 'here' });
  expect(await start('Fix', '--into', 'main')).not.toContain('is not the main branch');
  expect(landingOf(store.task(2).loop)?.kind).toBe(merge);
});

test('by hand lgtm merges nothing, also for a feature branch', async () => {
  setting('merge: hand\n');
  const feature = at('feature');
  expect(await start('Filter')).toContain('Merges into feature.');
  await workAndApprove(1, 'work.txt');
  await round();
  expect([store.task(1).state.kind, at('feature')]).toEqual(['done', feature]);
});

test('when the target is gone the task stops and asks you, and it goes on once the branch is back', async () => {
  await start('Filter');
  await workAndApprove(1, 'work.txt');
  git(project, 'branch', '-qm', 'feature', 'renamed');
  await round();
  expect(store.task(1).state).toMatchObject({ kind: 'needs-you', why: expect.stringContaining('There is no branch feature on this computer any more') });
  expect(git(project, 'branch', '--list', 'feature')).toBe('');
  git(project, 'branch', '-qm', 'renamed', 'feature');
  await lgtmIn(project, 'retry', '1');
  await round();
  expect(store.task(1).state.kind).toBe('done');
});

test('commits that you took off your branch do not come back with a task that began on them, and a rebase of the task goes on', async () => {
  const kept = at('feature');
  const wrong = commit(project, 'wrong.txt');
  await start('Filter');
  await workAndApprove(1, 'work.txt');
  git(project, 'reset', '-q', '--hard', kept);
  const newer = commit(project, 'newer.txt');
  await round();
  const { state } = store.task(1);
  expect(state).toMatchObject({ kind: 'needs-you', why: expect.stringContaining('wrong.txt') });
  expect(at('feature')).toBe(newer);
  const rebase = /git (rebase --onto feature \w+)/.exec((state as { why: string }).why)![1]!;

  await lgtmIn(project, 'retry', '1', '--why', `Run git ${rebase}`);
  await round();
  expect(store.task(1).step).toBe('do');
  const { folder } = store.task(1).place;
  git(folder, ...rebase.split(' '));
  store.record(1, { kind: 'passed', run: store.task(1).runs, why: '', proof: [], notDone: [] });
  await round();
  // The page shows the task's own changes from here, so not the missing commit as a file that the task deleted.
  expect(store.task(1).base).toBe(newer);
  store.record(1, { kind: 'approved', parts: [], commit: at('lgtm/task-1') });
  await round();
  expect(store.task(1).state.kind).toBe('done');
  expect(git(project, 'ls-tree', '--name-only', 'feature').split('\n')).toEqual(['feature.txt', 'newer.txt', 'page.txt', 'work.txt']);
  expect(git(project, 'log', '--format=%H', 'feature')).not.toContain(wrong);
});

test('commits that you took off your branch come back only when you bring them back yourself', async () => {
  const kept = at('feature');
  commit(project, 'wrong.txt');
  await start('Filter');
  await workAndApprove(1, 'work.txt');
  git(project, 'reset', '-q', '--hard', kept);
  await round();
  const merge = /git (merge \w+)/.exec((store.task(1).state as { why: string }).why)![1]!;
  git(project, ...merge.split(' '));
  await lgtmIn(project, 'retry', '1');
  await round();
  expect(store.task(1).state.kind).toBe('done');
  expect(existsSync(join(project, 'work.txt'))).toBe(true);
});

test('a task in the queue begins with the commit that its branch has when it is let in', async () => {
  atOnce = 1;
  await start('One');
  await start('Two');
  expect(store.task(2)).toMatchObject({ target: 'feature', state: { kind: 'queued' } });
  await lgtmIn(project, 'abandon', '1', '--why', 'enough');
  const newer = commit(project, 'newer.txt');
  await round();
  await round();
  expect(at('lgtm/task-2')).toBe(newer);
});

test('a task that waits for one with another target hears that it will not have that work', async () => {
  await start('Fix', '--into', 'main');
  const not = (waits: number) => `Task 1 merges into main and task ${waits} into feature. So the work of task 1 will not be in task ${waits}`;
  expect(await start('Filter', '--after', '1 | the fix')).toContain(not(2));
  await start('Sort');
  expect(await lgtmIn(project, 'link', '3', '--after', '1 | the fix')).toContain(not(3));
  expect(await lgtmIn(project, 'link', '3', '--after', '2 | the filter')).not.toContain('will not be in');
});

test('a start needs a handover, which keeps no secret and never gets into a commit', async () => {
  for (const more of [[], ['--handover', '  ']]) {
    await expect(lgtmIn(project, 'start', 'Filter', ...more)).rejects.toThrow('what was rejected and why, which files matter, and what the user cares about');
  }
  await lgtmIn(project, 'start', 'Filter', '--quick', '--handover', 'The key s3cret was rejected');
  await round();
  await round();
  const said = await lgtmIn(project, 'history', '1');
  expect(said).toMatch(/From the chat that started this task.*\nThe key .+ was rejected/);
  expect(said).not.toContain('s3cret');
  expect(said).toContain('It merges into feature. Its own changes start at commit ');
  expect(git(store.task(1).place.folder, 'status', '--porcelain')).toBe('');
});

test('a project whose main branch nothing names keeps the branch you started from, also when you switch your folder', async () => {
  git(project, 'branch', '-qm', 'main', 'trunk');
  expect(await start('Filter')).toContain('Merges into feature.');
  git(project, 'switch', '-q', 'trunk');
  await round();
  expect(await targetOf(project, store.task(1))).toBe('feature');
  expect(at('lgtm/task-1')).toBe(at('feature'));
});

test('a task from before tasks had a target keeps your normal folder and goes to main, beside one for a feature branch', async () => {
  const feature = at('feature');
  git(project, 'switch', '-q', 'main');
  store.create({ project: 'shop', title: 'Old', decisions: [], parts: [], loop: withMerge(quick(READY_MADE.build!)), chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: project } });
  await start('New', '--into', 'feature');
  expect(await start('Newer', '--into', 'main', '--after', '1 | the old one')).not.toContain('will not be in');
  git(project, 'switch', '-qc', 'lgtm/task-1');
  await workAndApprove(1, 'old.txt');
  await round();
  expect(store.task(1).state.kind).toBe('done');
  expect([at('main^2'), git(project, 'branch', '--show-current'), at('feature')]).toEqual([at('lgtm/task-1'), 'main', feature]);
  await workAndApprove(2, 'new.txt');
  await round();
  expect(at('feature^2')).toBe(at('lgtm/task-2'));
  expect(git(project, 'ls-tree', '--name-only', 'feature')).not.toContain('old.txt');
  expect(git(project, 'ls-tree', '--name-only', 'main')).not.toContain('new.txt');
});

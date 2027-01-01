import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { brief, NOTHING_KNOWN } from '../core/brief.ts';
import { type Landing, NeedsWork, NeedsYou } from '../core/landing.ts';
import { quick, withMerge } from '../core/loop.ts';
import { FIRST_MODELS } from '../core/models.ts';
import { READY_MADE } from '../core/ready-made.ts';
import type { Evidence } from '../core/proof.ts';
import { createTask, RETRY_AFTER_MS, type Task } from '../core/task.ts';
import { baseOf, goesAlong, mergeTrouble, putTogether } from '../folders/merge.ts';
import { fakeHost } from '../host/fake.ts';
import { CHECK, fakeGithub } from '../host/fake-github.ts';
import { createGithub, type Github } from '../host/github.ts';
import { openStore, type Store } from '../store/store.ts';
import { createDriver } from './driver.ts';
import { fakeSwarmFolders } from './fake-swarm.ts';
import { createFacts } from './facts.ts';
import { createLandings, type Landings } from './landings.ts';
import { createModels } from './models.ts';
import { createPost } from './post.ts';

const PUSH: Landing = { kind: 'push' };
const BRANCH: Landing = { kind: 'branch' };
const pullRequest = (then: 'you' | 'checks' | 'open', how: 'merge' | 'squash' | 'rebase' = 'merge'): Landing => ({ kind: 'pull-request', then, how });

/** Nobody abandoned the task or sent it back. */
const YES = () => true;
const NOTHING = () => {};

let project: string;
let server: string;
let github: ReturnType<typeof fakeGithub>;
let landings: Landings;
const git = (folder: string, ...args: string[]) => execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const at = (folder: string, name: string) => git(folder, 'rev-parse', name);
const branches = (folder: string) => git(folder, 'for-each-ref', '--format=%(refname:short)', 'refs/heads').split('\n');

/** A commit on top of another one, without touching any folder. */
function commitOn(folder: string, from: string, file: string, text: string): string {
  const blob = execFileSync('git', ['-C', folder, 'hash-object', '-w', '--stdin'], { input: text, encoding: 'utf8' }).trim();
  const index = { ...process.env, GIT_INDEX_FILE: join(mkdtempSync(join(tmpdir(), 'lgtm-index-')), 'index') };
  const run = (...args: string[]) => execFileSync('git', ['-C', folder, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { encoding: 'utf8', env: index }).trim();
  run('read-tree', from);
  run('update-index', '--add', '--cacheinfo', `100644,${blob},${file}`);
  return run('commit-tree', run('write-tree'), '-p', from, '-m', file);
}
/** Somebody else pushes to origin. */
function theyPush(file: string, text = file, branch = 'main'): string {
  const commit = commitOn(server, branch, file, text);
  git(server, 'update-ref', `refs/heads/${branch}`, commit);
  return commit;
}

let approved: string;
const taskWith = (landing: Landing, more: Partial<Task> = {}): Task => ({
  ...createTask(1, { project: 'shop', title: 'Filter the list', decisions: [], parts: [], loop: withMerge(quick(READY_MADE.build!), landing), chat: { id: 'mine', pid: 7 }, place: { kind: 'copy', folder: '', branch: 'lgtm/task-1', address: '', firstPort: 1 } }, 0),
  approvedCommit: approved, ...more,
});
/** Tests together with main, as lgtm does, and gives the task with the tested commit. */
const tested = (landing: Landing) => testedWith(landing);
async function testedWith(landing: Landing, more: Partial<Task> = {}): Promise<Task & { testedCommit: string }> {
  const task = taskWith(landing, more);
  const together = await putTogether(project, approved, 'Merge lgtm task 1', 'leave', await landings.targetFor(task));
  if (together.state !== 'ready') throw new Error(together.state);
  return { ...task, testedCommit: together.commit };
}
/** What the driver does with a landing that goes on at origin. */
async function away(landing: Landing, since = Date.now()): Promise<Task> {
  const task = await tested(landing);
  const landed = await landings.land(task, task.testedCommit, YES, NOTHING);
  if (landed.state !== 'away') throw new Error(landed.state);
  return { ...task, wasAtOrigin: true, ...(landed.pullRequest && { pullRequest: landed.pullRequest }), state: { kind: 'away', run: 1, since, says: landed.says, asks: landed.asks } };
}

let store: Store | undefined;
afterEach(() => {
  store?.close();
  store = undefined;
  vi.useRealTimers();
});

/** A task that the real driver brings to origin. Only the checks and GitHub are not real, so the task knows nothing that lgtm did not save itself. */
function drive(landing: Landing) {
  const limits = { agentsAtOnce: 2, openTasksPerProject: () => 3 };
  const saved = openStore(join(mkdtempSync(join(tmpdir(), 'lgtm-store-')), 'lgtm.db'), { limits, secretsOf: () => [] });
  store = saved;
  const orca = fakeHost();
  orca.opens('t');
  const passes = (run: number): Evidence => ({ run, at: 0, version: 'v1', steady: true, checks: [], shows: [] });
  const { round } = createDriver({ swarm: fakeSwarmFolders(),
    store: saved, host: orca.host, chats: orca.chats, post: createPost({ store: saved, runs: orca.runs }), limits, letIn: async () => {}, makePlace: async () => {}, proofOf: () => 'C:/proof', factsOf: createFacts(() => ({ name: 'Shop', folder: 'C:/shop' })), isInstalled: () => true, knownFor: () => NOTHING_KNOWN, testsOf: async () => null, leftOut: async () => [],
    versionOf: async () => 'v1', commitOf: async () => at(project, 'main'), baseOf: async (_, base) => base, check: async (_, run) => passes(run),
    async testTogether(task, commit, run) {
      const together = await putTogether(project, commit, 'Merge lgtm task 1', 'leave', await landings.targetFor(task));
      return together.state === 'ready' ? { state: 'tested', into: together.into, commit: together.commit, evidence: passes(run) } : together;
    },
    merge: landings.land, origin: landings, tokens: { over: async () => null, limitOf: () => null },
    models: createModels({ task: saved.task, list: () => FIRST_MODELS, inFile: () => null, newestCommit: async () => null, foundIn: async () => [] }),
  });
  const { id } = saved.create({ project: 'shop', title: 'Filter the list', decisions: [], parts: [], loop: withMerge(quick(READY_MADE.build!), landing), chat: { id: 'mine', pid: 7 }, place: { kind: 'normal', folder: project } });
  const task = () => saved.task(id);
  return {
    round, task, record: (event: Parameters<Store['record']>[1]) => saved.record(id, event), brief: () => brief(task(), saved.history(id)), last: () => saved.history(id).at(-1)!,
    /** The worker is done, the checks pass, you say yes, and lgtm goes on as far as it can. */
    async workAndApprove() {
      await round();
      saved.record(id, { kind: 'passed', run: task().runs, why: '', proof: [], notDone: [] });
      await round();
      saved.record(id, { kind: 'approved', parts: [], commit: approved });
      await round();
    },
  };
}

beforeEach(() => {
  const home = mkdtempSync(join(tmpdir(), 'lgtm-landing-'));
  [project, server] = [join(home, 'shop'), join(home, 'server.git')];
  mkdirSync(project);
  git(project, 'init', '-qb', 'main');
  for (const [name, value] of [['user.name', 't'], ['user.email', 't@example.com'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']] as const) git(project, 'config', name, value);
  writeFileSync(join(project, 'page.txt'), 'first\n');
  git(project, 'add', '.');
  git(project, 'commit', '-qm', 'first');
  git(home, 'clone', '-q', '--bare', project, server);
  git(project, 'remote', 'add', 'origin', server);
  approved = commitOn(project, 'main', 'work.txt', 'work');
  git(project, 'branch', 'lgtm/task-1', approved);
  github = fakeGithub(server);
  const real = createGithub(github.gh);
  // The fake GitHub lies in a folder, and lgtm reads the repository from the address.
  const onGithub: Github = { ...real, ready: (_, how) => real.ready('https://github.com/me/shop.git', how) };
  landings = createLandings({ folderOf: () => project, repositoryIn: () => 'me/shop', checksOf: () => ['Tests passed in 3 s\nmore'], github: onGithub });
});

test('push: exactly the tested commit goes to main at origin, and main here follows', async () => {
  const theirs = theyPush('theirs.txt');
  const task = await tested(PUSH);
  expect(at(project, `${task.testedCommit}^1`)).toBe(theirs);
  expect(await landings.land(task, task.testedCommit, YES, NOTHING)).toEqual({ state: 'merged', into: 'main' });
  expect([at(server, 'main'), at(project, 'main')]).toEqual([task.testedCommit, task.testedCommit]);
  expect(readFileSync(join(project, 'work.txt'), 'utf8')).toBe('work');
  expect(branches(server)).toEqual(['main']);
  // Once more after a crash, also when others went on.
  const later = theyPush('later.txt');
  expect(await landings.land(task, task.testedCommit, YES, NOTHING)).toEqual({ state: 'merged', into: 'main' });
  expect(at(server, 'main')).toBe(later);
});

test('push: after a crash between the push and main here, main here still follows', async () => {
  const task = await tested(PUSH);
  git(project, 'push', '-q', 'origin', `${task.testedCommit}:refs/heads/main`);
  expect(at(project, 'main')).not.toBe(task.testedCommit);
  expect(await landings.land(task, task.testedCommit, YES, NOTHING)).toEqual({ state: 'merged', into: 'main' });
  expect(at(project, 'main')).toBe(task.testedCommit);
});

test('push: when origin got other commits after the test, nothing is pushed and lgtm tests again', async () => {
  const task = await tested(PUSH);
  const theirs = theyPush('theirs.txt');
  const before = at(project, 'main');
  expect(await landings.land(task, task.testedCommit, YES, NOTHING)).toEqual({ state: 'moved', into: 'main' });
  expect([at(server, 'main'), at(project, 'main')]).toEqual([theirs, before]);
});

test('push: when main here got other commits after the test, nothing is pushed either', async () => {
  const task = await tested(PUSH);
  const before = at(server, 'main');
  git(project, 'commit', '-qm', 'mine', '--allow-empty');
  expect(await landings.land(task, task.testedCommit, YES, NOTHING)).toEqual({ state: 'moved', into: 'main' });
  expect(at(server, 'main')).toBe(before);
});

test('push: unsaved work in the way is found before the push, so nothing is half done', async () => {
  const task = await tested(PUSH);
  const before = at(server, 'main');
  writeFileSync(join(project, 'work.txt'), 'mine');
  expect(await landings.land(task, task.testedCommit, YES, NOTHING)).toMatchObject({ state: 'in the way', files: ['work.txt'] });
  expect(at(server, 'main')).toBe(before);
  expect(readFileSync(join(project, 'work.txt'), 'utf8')).toBe('mine');
});

test('push: an empty folder in the place of a new file is not in the way', async () => {
  const task = await tested(PUSH);
  mkdirSync(join(project, 'work.txt'));
  expect(await landings.land(task, task.testedCommit, YES, NOTHING)).toMatchObject({ state: 'merged' });
  expect(at(server, 'main')).toBe(task.testedCommit);
});

test('push: a bisect of main here is found before the push', async () => {
  const task = await tested(PUSH);
  const before = at(server, 'main');
  git(project, 'bisect', 'start');
  await expect(landings.land(task, task.testedCommit, YES, NOTHING)).rejects.toThrow('is in the middle of a bisect of main');
  expect(at(server, 'main')).toBe(before);
});

test('push: a main branch that origin protects stops the task and says why', async () => {
  const task = await tested(PUSH);
  const hook = join(server, 'hooks', 'update');
  writeFileSync(hook, '#!/bin/sh\nexit 1\n');
  chmodSync(hook, 0o755);
  const error = await landings.land(task, task.testedCommit, YES, NOTHING).catch((one: unknown) => one);
  expect(error).toBeInstanceOf(NeedsYou);
  expect((error as Error).message).toContain('origin does not take a push to main: hook declined');
  expect(at(project, 'main')).not.toBe(task.testedCommit);
});

test('push: when main here and at origin each have own commits, it stops before the checks', async () => {
  theyPush('theirs.txt');
  git(project, 'commit', '-qm', 'mine', '--allow-empty');
  await expect(tested(PUSH)).rejects.toThrow('each have commits that the other one does not have');
});

test('without an origin it stops before the checks and says so', async () => {
  git(project, 'remote', 'remove', 'origin');
  await expect(tested(PUSH)).rejects.toThrow('This project has no origin');
  await expect(tested(BRANCH)).rejects.toBeInstanceOf(NeedsYou);
});

test('branch: only the branch goes to origin, and the task waits until its work is in main there', async () => {
  const task = await away(BRANCH);
  expect(branches(server)).toEqual(['lgtm/task-1', 'main']);
  expect(at(server, 'lgtm/task-1')).toBe(approved);
  expect(task.state).toMatchObject({ asks: true, says: 'lgtm/task-1 is at origin and waits until you merge it into main' });
  expect(await landings.look(task)).toMatchObject({ state: 'waits', asks: true });
  // Squashed, so the commit itself is not there.
  theyPush('other.txt');
  theyPush('work.txt', 'work');
  expect(await landings.look(task)).toEqual({ state: 'merged' });
  expect(await landings.follow(task)).toBe('The work is in main at origin. main on this computer has it too');
  expect(at(project, 'main')).toBe(at(server, 'main'));
});

test('branch: only what you approved is pushed, also when the branch went on, and other commits there are never overwritten', async () => {
  git(project, 'branch', '-f', 'lgtm/task-1', commitOn(project, approved, 'later.txt', 'not approved'));
  const task = await tested(BRANCH);
  await landings.land(task, task.testedCommit, YES, NOTHING);
  expect(at(server, 'lgtm/task-1')).toBe(approved);
  const theirs = theyPush('theirs.txt', 'x', 'lgtm/task-1');
  await expect(landings.land({ ...task, wasAtOrigin: true }, task.testedCommit, YES, NOTHING)).rejects.toThrow('origin has other commits on lgtm/task-1');
  expect(at(server, 'lgtm/task-1')).toBe(theirs);
});

test('main here stays where it is when your unsaved work or your own commits are in the way, and the history says so', async () => {
  const task = await away(BRANCH);
  theyPush('work.txt', 'work');
  writeFileSync(join(project, 'work.txt'), 'mine');
  const before = at(project, 'main');
  expect(await landings.follow(task)).toMatch(/main on this computer stays as it was, because .*shop has unsaved work in work\.txt/);
  expect([at(project, 'main'), readFileSync(join(project, 'work.txt'), 'utf8')]).toEqual([before, 'mine']);
  git(project, 'commit', '-qm', 'mine', '--allow-empty');
  expect(await landings.follow(task)).toContain('because it has commits that origin does not have');
});

test('pull request: it has your title and the checks, and main moves nowhere', async () => {
  const before = at(server, 'main');
  const task = await away(pullRequest('you'));
  expect(github.all).toMatchObject([{ branch: 'lgtm/task-1', base: 'main', title: 'Filter the list', head: approved, body: 'Checked on one computer, together with the main branch:\n\n- Tests passed in 3 s\n' }]);
  expect(task).toMatchObject({ pullRequest: { number: 1, url: 'https://github.com/me/shop/pull/1' }, state: { asks: true } });
  expect([at(server, 'main'), at(project, 'main')]).toEqual([before, before]);
  expect(await landings.look(task)).toMatchObject({ state: 'waits', asks: true });
  github.merge(1);
  expect(await landings.mergeThere(task, YES)).toEqual({ state: 'merged' });
  expect(await landings.follow(task)).toBe('Pull request #1 is merged into main at origin. main on this computer has it too');
  expect(existsSync(join(project, 'work.txt'))).toBe(true);
  expect(github.count('pr merge')).toBe(0);
});

test('pull request: running it again after a crash at any point opens no second one', async () => {
  const task = await tested(pullRequest('you'));
  Object.assign(github.fail, { on: 'pr create', after: true });
  expect(await landings.land(task, task.testedCommit, YES, NOTHING)).toMatchObject({ state: 'away', pullRequest: { number: 1 } });
  expect(await landings.land(task, task.testedCommit, YES, NOTHING)).toMatchObject({ state: 'away', pullRequest: { number: 1 } });
  // You merged it before lgtm came back.
  github.merge(1);
  expect(await landings.land(task, task.testedCommit, YES, NOTHING)).toMatchObject({ state: 'away', pullRequest: { number: 1 } });
  expect(github.all).toHaveLength(1);
});

test('pull request: when GitHub refuses it, lgtm says what GitHub said', async () => {
  const task = await tested(pullRequest('you'));
  Object.assign(github.fail, { on: 'pr create', with: 'GraphQL: was submitted too quickly (createPullRequest)' });
  await expect(landings.land(task, task.testedCommit, YES, NOTHING)).rejects.toThrow('GitHub did not open a pull request: GraphQL: was submitted too quickly (createPullRequest)');
});

test('pull request, done once it is open: nothing looks at it again', async () => {
  const task = await tested(pullRequest('open'));
  expect(await landings.land(task, task.testedCommit, YES, NOTHING)).toEqual({ state: 'opened', pullRequest: { number: 1, url: 'https://github.com/me/shop/pull/1' } });
});

test('new work after you sent it back goes to the same pull request', async () => {
  await away(pullRequest('you'));
  approved = commitOn(project, approved, 'more.txt', 'more');
  const task = await away(pullRequest('you'));
  expect(task.pullRequest).toMatchObject({ number: 1 });
  expect(at(server, 'lgtm/task-1')).toBe(approved);
});

test.each(['merge', 'squash', 'rebase'] as const)('checks: lgtm merges a green pull request with "%s", and only at the commit that you approved', async (how) => {
  const task = await away(pullRequest('checks', how));
  expect(await landings.look(task)).toEqual({ state: 'green' });
  expect(github.count('pr merge')).toBe(0);
  expect(await landings.mergeThere(task, YES)).toEqual({ state: 'merged' });
  const call = github.calls.find((args) => args[1] === 'merge')!;
  expect(call).toEqual(['pr', 'merge', '1', '--repo', 'me/shop', `--${how}`, '--match-head-commit', approved]);
});

test('checks: what is no longer green when its turn comes is not merged', async () => {
  const task = await away(pullRequest('checks'));
  github.look.reviewDecision = 'REVIEW_REQUIRED';
  expect(await landings.mergeThere(task, YES)).toMatchObject({ state: 'waits', asks: true });
  expect(github.count('pr merge')).toBe(0);
});

test('checks: when main at origin got other commits after the test, lgtm does not merge and tests again', async () => {
  const task = await away(pullRequest('checks'));
  theyPush('theirs.txt');
  expect(await landings.mergeThere(task, YES)).toEqual({ state: 'moved', into: 'origin/main' });
  expect(github.count('pr merge')).toBe(0);
});

test('checks: gh can fail after GitHub merged it, and a refusal is told in the words of GitHub', async () => {
  const task = await away(pullRequest('checks'));
  Object.assign(github.fail, { on: 'pr merge', with: 'the base branch policy prohibits the merge' });
  expect(await landings.mergeThere(task, YES)).toEqual({ state: 'waits', says: 'GitHub did not merge pull request #1: the base branch policy prohibits the merge', asks: true });
  Object.assign(github.fail, { on: 'pr merge', after: true });
  expect(await landings.mergeThere(task, YES)).toEqual({ state: 'merged' });
});

test('before the long checks lgtm looks whether GitHub takes a pull request at all', async () => {
  github.access.squashMergeAllowed = false;
  await expect(landings.targetFor(taskWith(pullRequest('checks', 'squash')))).rejects.toThrow('does not allow "squash"');
  // You choose that on GitHub yourself, so it does not matter then.
  await landings.targetFor(taskWith(pullRequest('you', 'squash')));
});

test('before your yes you see which commits of your main branch go to origin too', async () => {
  git(project, 'fetch', '-q', 'origin');
  expect(await goesAlong(project, approved, 'main', PUSH)).toEqual([]);
  git(project, 'commit', '-qm', 'Not pushed yet', '--allow-empty');
  const onTop = commitOn(project, 'main', 'work.txt', 'work');
  const line = [expect.stringMatching(/^[0-9a-f]+ Not pushed yet$/)];
  expect(await goesAlong(project, onTop, 'main', PUSH)).toEqual(line);
  expect(await goesAlong(project, onTop, 'main', BRANCH)).toEqual(line);
  // This work began before that commit, so its branch does not have it.
  expect(await goesAlong(project, approved, 'main', BRANCH)).toEqual([]);
  expect(await goesAlong(project, onTop, 'main', { kind: 'here' })).toEqual([]);
});

test('before your yes the clash is looked for with the main branch that counts, and unsaved work only where it can be in the way', async () => {
  theyPush('work.txt', 'theirs');
  git(project, 'fetch', '-q', 'origin', '+main:refs/remotes/origin/main');
  writeFileSync(join(project, 'work.txt'), 'mine');
  expect(await mergeTrouble(project, approved, 'main', { kind: 'here' })).toMatchObject({ into: 'main', clash: [], unsaved: ['work.txt'] });
  expect(await mergeTrouble(project, approved, 'main', PUSH)).toMatchObject({ into: 'origin/main', clash: ['work.txt'], unsaved: ['work.txt'] });
  expect(await mergeTrouble(project, approved, 'main', pullRequest('you'))).toMatchObject({ into: 'origin/main', clash: ['work.txt'], unsaved: [] });
});

test('after the main branch of origin is merged into a task, its page shows only its own changes', async () => {
  const base = at(project, 'main');
  const theirs = theyPush('theirs.txt');
  git(project, 'fetch', '-q', 'origin', '+main:refs/remotes/origin/main');
  git(project, 'switch', '-q', 'lgtm/task-1');
  git(project, 'merge', '-q', '--no-edit', 'refs/remotes/origin/main');
  expect(await baseOf(project, base, 'main')).toBe(theirs);
});

test('a password in the address of origin never gets into the words', async () => {
  git(project, 'remote', 'set-url', 'origin', 'https://me:s3cret@localhost:1/shop.git');
  const error = (await landings.targetFor(taskWith(PUSH)).catch((one: unknown) => one)) as Error;
  expect(error.message).toContain('origin did not answer');
  expect(error.message).not.toContain('s3cret');
});

test('checks: work that you sent back a moment before the merge is not merged', async () => {
  const task = await away(pullRequest('checks'));
  await landings.mergeThere(task, () => false);
  expect(github.count('pr merge')).toBe(0);
});

test('a task that you abandon while lgtm works at origin pushes nothing more and opens no pull request', async () => {
  const before = branches(server);
  for (const landing of [PUSH, BRANCH, pullRequest('you')]) {
    const task = await tested(landing);
    const main = at(server, 'main');
    expect(await landings.land(task, task.testedCommit, () => false, NOTHING)).toEqual({ state: 'stopped' });
    expect([branches(server), at(server, 'main'), github.count('pr create')]).toEqual([before, main, 0]);
  }
  // Abandoned during the push of the branch.
  const task = await tested(pullRequest('you'));
  let asked = 0;
  expect(await landings.land(task, task.testedCommit, () => ++asked === 1, NOTHING)).toEqual({ state: 'stopped', did: 'lgtm/task-1 is at origin, without a pull request' });
  expect(github.count('pr create')).toBe(0);
});

test('push: a commit that you took off main after the test never goes to origin', async () => {
  git(project, 'commit', '-qm', 'secret', '--allow-empty');
  const secret = at(project, 'main');
  approved = commitOn(project, 'main', 'work.txt', 'work');
  const task = { ...(await testedWith(PUSH, { alongSeen: [`${secret.slice(0, 7)} secret`] })) };
  const before = at(server, 'main');
  git(project, 'reset', '-q', '--hard', 'HEAD^');
  expect(await landings.land(task, task.testedCommit, YES, NOTHING)).toEqual({ state: 'moved', into: 'main' });
  expect(at(server, 'main')).toBe(before);
});

test('push: work that you merged here yourself still goes to origin', async () => {
  git(project, 'merge', '-q', '--ff-only', 'lgtm/task-1');
  const task = await testedWith(PUSH, { alongSeen: [git(project, 'log', '-1', '--format=%h %s')] });
  expect(await landings.land(task, task.testedCommit, YES, NOTHING)).toEqual({ state: 'merged', into: 'main' });
  expect(at(server, 'main')).toBe(at(project, 'main'));
});

test('commits that the page did not name before your yes never go along', async () => {
  git(project, 'commit', '-qm', 'Not finished', '--allow-empty');
  const error = await tested(PUSH).catch((one: unknown) => one);
  expect(error).toBeInstanceOf(NeedsYou);
  expect((error as Error).message).toMatch(/^Another commit would go to origin with this work, and the page did not name it before your yes: [0-9a-f]+ Not finished\./);
  await expect(testedWith(PUSH, { alongSeen: [git(project, 'log', '-1', '--format=%h %s')] })).resolves.toBeDefined();
  // The branch began before that commit, so nothing goes along with it.
  await expect(tested(BRANCH)).resolves.toBeDefined();
});

test('commits of others on the branch at origin send the work back before the long checks', async () => {
  await away(BRANCH);
  theyPush('theirs.txt', 'x', 'lgtm/task-1');
  const error = await testedWith(BRANCH, { wasAtOrigin: true }).catch((one: unknown) => one);
  expect(error).toBeInstanceOf(NeedsWork);
  expect((error as Error).message).toContain('merge origin/lgtm/task-1 into lgtm/task-1 and commit');
  git(project, 'fetch', '-q', 'origin', '+lgtm/task-1:refs/remotes/origin/lgtm/task-1');
  approved = commitOn(project, 'refs/remotes/origin/lgtm/task-1', 'more.txt', 'more');
  await away(BRANCH);
  expect(at(server, 'lgtm/task-1')).toBe(approved);
});

test('your normal folder goes back to main once the pull request is open or closed, so the next task does not begin on this one', async () => {
  const place = { kind: 'normal', folder: project } as const;
  git(project, 'switch', '-q', 'lgtm/task-1');
  const task = await testedWith(pullRequest('open'), { place });
  await landings.land(task, task.testedCommit, YES, NOTHING);
  expect(git(project, 'branch', '--show-current')).toBe('main');
  git(project, 'switch', '-q', 'lgtm/task-1');
  await landings.leave(task);
  expect(git(project, 'branch', '--show-current')).toBe('main');
  // Somebody can work in it again by the time that lgtm brings main along, so that alone never moves it.
  git(project, 'switch', '-q', 'lgtm/task-1');
  await landings.follow(task);
  expect(git(project, 'branch', '--show-current')).toBe('lgtm/task-1');
});

test('before your yes you also see the commits of another task that this one began on', async () => {
  git(project, 'fetch', '-q', 'origin');
  const own = commitOn(project, approved, 'two.txt', 'two');
  expect(await goesAlong(project, own, 'main', pullRequest('you'), approved)).toEqual([expect.stringMatching(/ work\.txt$/)]);
});

test('your Git settings never add a tag to a push, and lgtm does not push to another address than it reads from', async () => {
  git(project, 'config', 'push.followTags', 'true');
  git(project, 'tag', '-am', 'private', 'v1', 'main');
  const task = await tested(PUSH);
  await landings.land(task, task.testedCommit, YES, NOTHING);
  expect(git(server, 'tag')).toBe('');
  git(project, 'config', 'remote.origin.pushurl', `${server}-other`);
  await expect(tested(BRANCH)).rejects.toThrow('origin pushes to another address than it reads from');
});

test('a pull request that somebody pointed at another branch is never merged, and never counts as merged', async () => {
  const task = await away(pullRequest('checks'));
  github.all[0]!.base = 'dev';
  expect(await landings.look(task)).toMatchObject({ state: 'waits', asks: true, says: 'Pull request #1 goes into dev and not into origin/main. Change that on GitHub, or send it back' });
  github.all[0]!.state = 'MERGED';
  expect(await landings.look(task)).toMatchObject({ state: 'waits', asks: true });
});

test('checks: a check that failed for the push sends the work back, also when the later run for the pull request is good', async () => {
  const task = await away(pullRequest('checks'));
  const of = (run: number, more: object) => ({ ...CHECK, detailsUrl: `https://github.com/me/shop/actions/runs/${run}/job/1`, ...more });
  github.runs.push({ databaseId: 1, event: 'push' }, { databaseId: 2, event: 'pull_request' });
  Object.assign(github.look, { mergeStateStatus: 'UNSTABLE', statusCheckRollup: [of(1, { status: 'IN_PROGRESS', conclusion: '' }), of(2, { startedAt: '2026-12-30T10:00:02Z' })] });
  expect(await landings.look(task)).toMatchObject({ state: 'waits', asks: false, says: 'Pull request #1 waits for one check on GitHub' });
  github.look.statusCheckRollup[0] = of(1, { conclusion: 'FAILURE' });
  expect(await landings.look(task)).toEqual({ state: 'back', why: 'Tests failed on GitHub, in pull request #1' });
});

test('a pull request that you closed is never taken for an open one, and the next try opens a new one', async () => {
  const task = await away(pullRequest('you'));
  Object.assign(github.all[0]!, { state: 'CLOSED', head: approved });
  expect(await landings.land(task, task.testedCommit!, YES, NOTHING)).toMatchObject({ state: 'away', pullRequest: { number: 2 } });
});

test('push: a commit that somebody takes off main at origin during the push does not come back', async () => {
  const first = at(server, 'main');
  const theirs = theyPush('theirs.txt');
  const task = await tested(PUSH);
  // The last question before the push is the last moment for that.
  const takeOff = () => {
    git(server, 'update-ref', 'refs/heads/main', first);
    return true;
  };
  expect(at(project, `${task.testedCommit}^1`)).toBe(theirs);
  expect(await landings.land(task, task.testedCommit, takeOff, NOTHING)).toEqual({ state: 'moved', into: 'main' });
  expect(at(server, 'main')).toBe(first);
});

test('a branch of the same name that this task never pushed belongs to somebody else, so lgtm asks you', async () => {
  theyPush('theirs.txt');
  git(server, 'branch', 'lgtm/task-1', theyPush('colleague.txt'));
  git(server, 'update-ref', 'refs/heads/main', at(server, 'main^'));
  for (const landing of [BRANCH, pullRequest('you')]) {
    const error = await tested(landing).catch((one: unknown) => one);
    expect(error).toBeInstanceOf(NeedsYou);
    expect((error as Error).message).toContain('origin already has a branch lgtm/task-1 with other commits, and this task did not push it');
  }
});

test('a project that has its main branch only at origin can use a pull request and the branch only', async () => {
  git(project, 'switch', '-qc', 'dev');
  git(project, 'fetch', '-q', 'origin', '+main:refs/remotes/origin/main');
  git(project, 'remote', 'set-head', 'origin', 'main');
  git(project, 'branch', '-qD', 'main');
  await away(pullRequest('you'));
  const task = await away(BRANCH);
  theyPush('work.txt', 'work');
  expect(await landings.follow(task)).toBe('The work is in main at origin. main on this computer stays as it was, because there is none');
});

test('when the push worked and opening the pull request failed, lgtm still knows that the branch at origin is its own', async () => {
  const { round, task, record, brief: told, last, workAndApprove } = drive(pullRequest('you'));
  github.fail.on = 'pr create';
  await workAndApprove();
  github.fail.on = 'pr create';
  vi.useFakeTimers({ now: Date.now() + RETRY_AFTER_MS, toFake: ['Date'] });
  await round();
  expect(task()).toMatchObject({ step: 'lgtm:merge', state: { kind: 'needs-you', why: expect.stringContaining('GitHub did not open a pull request') } });
  expect(at(server, 'lgtm/task-1')).toBe(approved);

  record({ kind: 'retried', why: 'Use the short name', change: true });
  const theirs = theyPush('theirs.txt', 'x', 'lgtm/task-1');
  approved = commitOn(project, approved, 'more.txt', 'more');
  await round();
  expect(told()).toContain('lgtm pushed this branch to origin before');
  record({ kind: 'passed', run: task().runs, why: '', proof: [], notDone: [] });
  await round();
  record({ kind: 'approved', parts: [], commit: approved });
  await round();
  expect(task()).toMatchObject({ step: 'do', state: { kind: 'ready' } });
  expect(last().why).toContain('merge origin/lgtm/task-1 into lgtm/task-1 and commit');
  expect(at(server, 'lgtm/task-1')).toBe(theirs);
});

test('push: a project without a main branch on this computer hears that in words, before the long checks', async () => {
  git(project, 'switch', '-qc', 'dev');
  git(project, 'fetch', '-q', 'origin', '+main:refs/remotes/origin/main');
  git(project, 'remote', 'set-head', 'origin', 'main');
  git(project, 'branch', '-qD', 'main');
  const error = await tested(PUSH).catch((one: unknown) => one);
  expect(error).toBeInstanceOf(NeedsYou);
  expect((error as Error).message).toBe('There is no branch main on this computer. Create it, for example with "git branch main origin/main", and then try again');
});

test('branch only: a commit of somebody else at origin sends the work back to take it in', async () => {
  const { task, record, last, workAndApprove } = drive(BRANCH);
  await workAndApprove();
  expect(task().state.kind).toBe('away');
  record({ kind: 'retried', why: 'Use the short name', change: true });
  theyPush('theirs.txt', 'x', 'lgtm/task-1');
  await workAndApprove();
  expect(task()).toMatchObject({ step: 'do', state: { kind: 'ready' } });
  expect(last().why).toContain('merge origin/lgtm/task-1 into lgtm/task-1 and commit');
});

test('when origin took the push and its answer never came, a commit that somebody adds there is still taken in', async () => {
  const { round, task, last, brief: told, workAndApprove } = drive(BRANCH);
  // The connection breaks off after origin saved the branch.
  git(project, 'config', 'remote.origin.receivepack', "sh -c 'git-receive-pack \"$1\"; exit 1' --");
  await workAndApprove();
  expect(task().state).toMatchObject({ kind: 'paused', why: expect.stringContaining('The push did not work') });
  expect(at(server, 'lgtm/task-1')).toBe(approved);
  git(project, 'config', '--unset', 'remote.origin.receivepack');
  const theirs = theyPush('theirs.txt', 'x', 'lgtm/task-1');
  vi.useFakeTimers({ now: Date.now() + RETRY_AFTER_MS, toFake: ['Date'] });
  await round();
  expect(task()).toMatchObject({ step: 'do', state: { kind: 'ready' } });
  expect(last().why).toContain('merge origin/lgtm/task-1 into lgtm/task-1 and commit');
  expect(at(server, 'lgtm/task-1')).toBe(theirs);
  await round();
  expect(told()).toContain('Before you begin, run "git fetch origin"');
});

test('without any main branch and with no branch open, lgtm says that and names no command that Git refuses', async () => {
  git(project, 'remote', 'remove', 'origin');
  git(project, 'switch', '-q', '--detach', 'main');
  git(project, 'branch', '-qD', 'main');
  await expect(tested({ kind: 'here' })).rejects.toThrow('No branch is open in the project folder');
});

test('when a push never reached origin, a branch of somebody else with that name stays theirs', async () => {
  const { round, task, record, brief: told, workAndApprove } = drive(BRANCH);
  git(project, 'config', 'remote.origin.receivepack', "sh -c 'exit 1' --");
  await workAndApprove();
  expect(task().state.kind).toBe('paused');
  git(project, 'config', '--unset', 'remote.origin.receivepack');
  const theirs = theyPush('theirs.txt');
  git(server, 'branch', 'lgtm/task-1', theirs);
  vi.useFakeTimers({ now: Date.now() + RETRY_AFTER_MS, toFake: ['Date'] });
  await round();
  expect(task().state).toMatchObject({ kind: 'needs-you', why: expect.stringContaining('this task did not push it') });
  record({ kind: 'retried', why: 'Use the short name', change: true });
  await round();
  expect(told()).toContain(`only if it exists and has one of these commits in it: ${approved}`);
  expect(at(server, 'lgtm/task-1')).toBe(theirs);
});

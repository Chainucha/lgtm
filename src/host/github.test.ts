import { expect, test } from 'vitest';
import { NeedsYou } from '../core/landing.ts';
import { CHECK } from './fake-github.ts';
import { createGithub, repositoryIn } from './github.ts';

const failing = (more: object) => createGithub(async () => { throw Object.assign(new Error('Command failed: gh repo view'), more); });
const access = { viewerPermission: 'ADMIN', isArchived: false, mergeCommitAllowed: true, squashMergeAllowed: true, rebaseMergeAllowed: true };
const answering = (answer: object) => createGithub(async () => JSON.stringify(answer));
const HERE = 'https://github.com/me/shop.git';

test.each([
  ['https://github.com/me/shop.git', 'me/shop'], ['https://github.com/me/shop', 'me/shop'], ['https://token@github.com/me/shop.js.git/', 'me/shop.js'], ['git@github.com:me/shop.git', 'me/shop'],
  ['ssh://git@github.com/me/shop.git', 'me/shop'], ['ssh://git@github.com:22/me/shop', 'me/shop'],
  ['https://gitlab.com/me/shop.git', null], ['https://github.com.evil.example/me/shop', null], ['https://evil.example/github.com/me/shop', null], ['C:/servers/shop.git', null], ['https://github.com/me', null],
])('reads the repository out of %s', (address, repository) => {
  expect(repositoryIn(address)).toBe(repository);
});

test.each([
  ['gh is missing', { code: 'ENOENT' }, 'gh is not on this computer'],
  ['gh is not signed in', { stderr: 'To get started with GitHub CLI, please run:  gh auth login' }, 'gh is not signed in'],
  ['the account sees nothing', { stderr: "GraphQL: Could not resolve to a Repository with the name 'me/shop'. (repository)" }, 'can not see me/shop'],
])('when %s it says what you can do, and stops at once', async (_, error, says) => {
  await expect(failing(error).ready(HERE, null)).rejects.toThrow(says);
  await expect(failing(error).ready(HERE, null)).rejects.toBeInstanceOf(NeedsYou);
});

test('a network that is gone is no reason to stop at once', async () => {
  const error = await failing({ stderr: 'error connecting to api.github.com' }).ready(HERE, null).catch((one: unknown) => one);
  expect(error).not.toBeInstanceOf(NeedsYou);
  expect((error as Error).message).toBe('GitHub did not answer: error connecting to api.github.com');
});

test('it looks first whether your account may write, and whether the repository allows this way to merge', async () => {
  await expect(answering({ ...access, viewerPermission: 'READ' }).ready(HERE, null)).rejects.toThrow('may not write to me/shop');
  await expect(answering({ ...access, squashMergeAllowed: false }).ready(HERE, 'squash')).rejects.toThrow('does not allow "squash"');
  expect(await answering({ ...access, squashMergeAllowed: false }).ready(HERE, 'merge')).toBe('me/shop');
  await expect(answering(access).ready('https://gitlab.com/me/shop', null)).rejects.toThrow('not on github.com');
});

const view = { state: 'OPEN', baseRefName: 'main', headRefOid: 'a', isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: '', statusCheckRollup: [] as object[] };
const checksOf = async (...checks: object[]) => (await answering({ ...view, statusCheckRollup: checks }).look('me/shop', 1)).checks;

test('both kinds of checks on GitHub are read, and a word that lgtm does not know is not good', async () => {
  const run = (name: string, more: object) => ({ ...CHECK, name, ...more });
  expect(await checksOf(
    run('a', {}), run('b', { conclusion: 'SKIPPED' }), run('c', { conclusion: 'FAILURE' }), run('d', { conclusion: 'CANCELLED' }), run('e', { conclusion: 'SOMETHING_NEW' }), run('f', { status: 'IN_PROGRESS', conclusion: '' }),
    { __typename: 'StatusContext', context: 'g', state: 'SUCCESS' }, { __typename: 'StatusContext', context: 'h', state: 'PENDING' }, { __typename: 'StatusContext', context: 'i', state: 'ERROR' },
  )).toEqual(['good', 'good', 'bad', 'other', 'other', 'running', 'good', 'running', 'bad'].map((result, i) => ({ name: 'abcdefghi'[i], result })));
});

test('only the newest run of a check counts, and one that did not start yet is the newest', async () => {
  const failed = { ...CHECK, conclusion: 'FAILURE' };
  const later = { ...CHECK, startedAt: '2026-12-30T11:00:00Z' };
  const queued = { ...CHECK, status: 'QUEUED', conclusion: '', startedAt: '0001-01-01T00:00:00Z' };
  expect(await checksOf(failed, later)).toEqual([{ name: 'Tests', result: 'good' }]);
  expect(await checksOf(later, failed)).toEqual([{ name: 'Tests', result: 'good' }]);
  expect(await checksOf(later, queued)).toEqual([{ name: 'Tests', result: 'running' }]);
  expect(await checksOf(CHECK, failed)).toEqual([{ name: 'Tests', result: 'bad' }]);
  expect(await checksOf(CHECK, { ...failed, workflowName: 'Other' })).toEqual([{ name: 'Tests', result: 'good' }, { name: 'Tests', result: 'bad' }]);
});

/** The same check in two runs of one workflow, with the event of each run. */
async function twoRuns(older: object, newer: object, events: string[]) {
  const url = (run: number) => ({ detailsUrl: `https://github.com/me/shop/actions/runs/${run}/job/9` });
  const checks = [{ ...CHECK, ...url(11), ...older }, { ...CHECK, ...url(12), startedAt: '2026-12-30T10:00:02Z', ...newer }];
  const github = createGithub(async (args) => JSON.stringify(args[0] === 'run' ? events.map((event, i) => ({ databaseId: 11 + i, event })) : { ...view, statusCheckRollup: checks }));
  return (await github.look('me/shop', 1)).checks.map(({ result }) => result);
}

test('a run for the push and one for the pull request both count, so a newer good one never hides a failed or a running one', async () => {
  const events = ['push', 'pull_request'];
  expect(await twoRuns({ conclusion: 'FAILURE' }, {}, events)).toEqual(['bad', 'good']);
  expect(await twoRuns({ status: 'IN_PROGRESS', conclusion: '' }, {}, events)).toEqual(['running', 'good']);
  // Closing and opening a pull request starts a new run for the same event, and the old one is over.
  expect(await twoRuns({ conclusion: 'FAILURE' }, {}, ['pull_request', 'pull_request'])).toEqual(['good']);
  expect(await twoRuns({ conclusion: 'CANCELLED' }, {}, ['pull_request', 'pull_request'])).toEqual(['good']);
  // GitHub did not say what the runs were for.
  expect(await twoRuns({ conclusion: 'FAILURE' }, {}, [])).toEqual(['bad', 'good']);
});

test('the address for ssh through a firewall is GitHub too', async () => {
  expect(await answering(access).ready('ssh://git@ssh.github.com:443/me/shop.git', null)).toBe('me/shop');
});

test('the pull request from a fork with the same branch name is never taken for yours', async () => {
  const theirs = { number: 7, url: 'https://github.com/me/shop/pull/7', state: 'OPEN', headRefOid: 'x', isCrossRepository: true };
  const all: object[] = [theirs];
  const github = createGithub(async (args) => {
    if (args[1] === 'create') all.push({ ...theirs, number: 8, url: 'https://github.com/me/shop/pull/8', isCrossRepository: false });
    return JSON.stringify(all);
  });
  expect(await github.open('me/shop', { branch: 'lgtm/task-1', head: 'mine', into: 'main', title: 't', text: 'b' })).toEqual({ number: 8, url: 'https://github.com/me/shop/pull/8' });
});

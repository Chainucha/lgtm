import { expect, test } from 'vitest';
import type { Then } from './landing.ts';
import { type GithubCheck, judgePullRequest, type PullRequestNow, pullRequestText } from './pull-request.ts';

const MINUTE = 60_000;
const check = (result: GithubCheck['result'], name: string = result): GithubCheck => ({ name, result });
const green: PullRequestNow = { state: 'OPEN', base: 'main', head: 'mine', isDraft: false, mergeable: 'MERGEABLE', mergeState: 'CLEAN', review: '', checks: [check('good')] };
const judge = (now: Partial<PullRequestNow>, { then = 'checks', minutes = 5 }: { then?: Then; minutes?: number } = {}) =>
  judgePullRequest({ ...green, ...now }, { number: 12, then, approvedCommit: 'mine', branch: 'lgtm/task-1', into: 'origin/main', since: 0 }, minutes * MINUTE);

test('green means: your commit, all checks passed, and GitHub would merge it', () => {
  expect(judge({})).toEqual({ state: 'green' });
  expect(judge({ mergeState: 'HAS_HOOKS', review: 'APPROVED' })).toEqual({ state: 'green' });
});

test.each<[string, Partial<PullRequestNow>, string, boolean]>([
  ['a check still runs, also when another one failed', { checks: [check('running'), check('bad')] }, 'waits for one check on GitHub', false],
  ['GitHub does not know yet', { mergeable: 'UNKNOWN' }, 'until GitHub knows whether it can be merged', false],
  ['GitHub does not know its state yet', { mergeState: 'UNKNOWN' }, 'until GitHub knows whether it can be merged', false],
  ['a check was cancelled', { checks: [check('good'), check('other', 'Deploy')] }, 'a check without a clear result: Deploy', true],
  ['a review is needed', { review: 'REVIEW_REQUIRED', mergeState: 'BLOCKED' }, 'needs a review on GitHub', true],
  ['somebody asked for changes', { review: 'CHANGES_REQUESTED' }, 'asked for changes', true],
  ['it is a draft', { isDraft: true }, 'is a draft', true],
  ['somebody added commits', { head: 'theirs' }, 'commits that you did not approve here', true],
  ['a rule holds it', { mergeState: 'BLOCKED' }, 'calls it "BLOCKED"', true],
  ['GitHub says a new word', { mergeState: 'SOMETHING_NEW' }, 'calls it "SOMETHING_NEW"', true],
  ['GitHub says a new word about clashes', { mergeable: 'MAYBE' }, 'does not let lgtm merge', true],
  ['GitHub has a new state', { state: 'QUEUED' }, 'does not know what that means', true],
  ['main went on and the rules want it in', { mergeState: 'BEHIND' }, 'wants the newest origin/main', true],
])('not green and not failed: %s', (_, now, says, asks) => {
  expect(judge(now)).toEqual({ state: 'waits', says: expect.stringContaining(says), asks });
});

test('no checks are never green. After ten minutes lgtm asks you', () => {
  expect(judge({ checks: [] }, { minutes: 9 })).toMatchObject({ state: 'waits', asks: false });
  expect(judge({ checks: [] }, { minutes: 10 })).toMatchObject({ state: 'waits', asks: true, says: expect.stringContaining('started no checks') });
});

test('a commit that GitHub did not see yet is no reason to ask you', () => {
  expect(judge({ head: 'older', checks: [check('bad')] }, { minutes: 1 })).toMatchObject({ state: 'waits', asks: false });
});

test('a failed check or a clash sends the work back, and says what to do', () => {
  expect(judge({ checks: [check('good'), check('bad', 'Tests'), check('bad', 'Types')] })).toEqual({ state: 'back', why: 'Tests and Types failed on GitHub, in pull request #12' });
  // GitHub starts no checks for a pull request that clashes.
  expect(judge({ mergeable: 'CONFLICTING', mergeState: 'DIRTY', checks: [] }, { minutes: 0 })).toEqual({ state: 'back', why: 'Pull request #12 clashes with origin/main. Merge origin/main into lgtm/task-1, solve it there and commit' });
});

test('when you merge it yourself, nothing sends the work back, and it always waits for you', () => {
  expect(judge({ checks: [check('bad')] }, { then: 'you' })).toEqual({ state: 'waits', says: 'Pull request #12 waits until you merge it on GitHub', asks: true });
  expect(judge({ mergeable: 'CONFLICTING' }, { then: 'you' })).toMatchObject({ state: 'waits', says: expect.stringContaining('clashes with origin/main'), asks: true });
});

test.each<Then>(['you', 'checks'])('what somebody did on GitHub counts, whoever should have done it (%s)', (then) => {
  expect(judge({ state: 'MERGED', head: 'theirs' }, { then })).toEqual({ state: 'merged' });
  expect(judge({ state: 'CLOSED' }, { then })).toEqual({ state: 'closed' });
});

test('the text of a pull request has only the first line of each check', () => {
  expect(pullRequestText(['Tests passed in 3 s\nsecret output', 'Types passed in 1 s'])).toBe('Checked on one computer, together with the main branch:\n\n- Tests passed in 3 s\n- Types passed in 1 s\n');
});

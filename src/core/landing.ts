export type Then = 'you' | 'checks' | 'open';
export type How = 'merge' | 'squash' | 'rebase';

/** How approved work reaches its target. Every way but `here` is only for the main branch. A task keeps the one it started with. Without one, you merge by hand. */
export type Landing =
  | { kind: 'here' }
  | { kind: 'push' }
  | { kind: 'branch' }
  /** `then` is what ends the task. `how` counts only for `checks`, where lgtm merges on GitHub itself. */
  | { kind: 'pull-request'; then: Then; how: How };

export type Strategy = 'lgtm' | 'hand' | 'push' | 'pull-request' | 'branch';

type Chosen = { merge: Strategy; pull_request: { then: Then; how: How } };

/** Nothing of a feature branch goes to origin, so when the target is not the main branch the work is merged here whatever the project says. */
export function landingFor(project: Chosen, isMain = true): Landing | null {
  const landing = strategyOf(project);
  return landing && !isMain ? { kind: 'here' } : landing;
}

function strategyOf({ merge, pull_request }: Chosen): Landing | null {
  switch (merge) {
    case 'hand':
      return null;
    case 'lgtm':
      return { kind: 'here' };
    case 'push':
    case 'branch':
      return { kind: merge };
    case 'pull-request':
      return { kind: merge, ...pull_request };
    default:
      return merge satisfies never;
  }
}

/** The work comes on top of the main branch at origin, and lgtm never merges it here first. */
export const isAtOrigin = (landing: Landing | null): boolean => landing?.kind === 'branch' || landing?.kind === 'pull-request';

type Words = {
  /** The last step of the task. */
  step: string;
  handsOver: string;
  /** The button of your last yes. */
  yes: string;
  /** The same when you leave what an agent found as it is. */
  anyway: string;
  /** What happens after your yes. */
  means: string;
  /** What the page says once it happened. */
  after: string;
  /** Where the work is when the task is done. */
  done: string;
};

const HAND: Words = {
  step: '', handsOver: '', yes: 'Approve', anyway: 'Go on anyway', means: 'You merge it yourself.', after: 'Approved. Ready for you to merge.', done: 'Done',
};
const HERE: Words = {
  step: 'Merge', handsOver: 'The work in the branch that it merges into, on this computer', yes: 'Approve and merge', anyway: 'Merge anyway',
  means: 'lgtm merges on this computer when all of it passes. It does not push.', after: 'Approved. Everything passed, and it is merged.', done: 'Done and merged by lgtm',
};
const PUSH: Words = {
  step: 'Merge and push', handsOver: 'The work in the main branch here and at origin', yes: 'Approve, merge and push', anyway: 'Merge and push anyway',
  means: 'lgtm merges on this computer and pushes main to origin when all of it passes.', after: 'Approved. Everything passed, and it is merged and pushed.', done: 'Done, merged and pushed to origin',
};
const BRANCH: Words = {
  step: 'Push the branch', handsOver: 'The work in the main branch at origin', yes: 'Approve and push the branch', anyway: 'Push the branch anyway',
  means: 'lgtm pushes only the branch when all of it passes. You merge it.', after: 'Approved. The work is in main at origin.', done: 'Done, and in main at origin',
};
const PULL_REQUEST = { step: 'Pull request', yes: 'Approve and open a PR', anyway: 'Open a PR anyway' };
const PULL_REQUESTS: Record<Then, Words> = {
  you: {
    ...PULL_REQUEST, handsOver: 'A pull request that you merged on GitHub',
    means: 'lgtm opens a pull request when all of it passes. You merge it on GitHub.', after: 'Approved. The pull request is merged.', done: 'Done, and merged on GitHub',
  },
  checks: {
    ...PULL_REQUEST, handsOver: 'A pull request that lgtm merged on GitHub',
    means: 'lgtm opens a pull request when all of it passes, and merges it when the checks on GitHub are green.', after: 'Approved. The pull request is merged.', done: 'Done, and merged on GitHub',
  },
  open: {
    ...PULL_REQUEST, handsOver: 'An open pull request on GitHub',
    means: 'lgtm opens a pull request when all of it passes, and the task is then done.', after: 'Approved. The pull request is open.', done: 'Done. The pull request is open',
  },
};

/** The words for one way, on every page and in every command. */
export function wordsFor(landing: Landing | null): Words {
  switch (landing?.kind) {
    case undefined:
      return HAND;
    case 'here':
      return HERE;
    case 'push':
      return PUSH;
    case 'branch':
      return BRANCH;
    case 'pull-request':
      return PULL_REQUESTS[landing.then];
    default:
      return landing satisfies never;
  }
}

/** Only you can solve this, so another try by itself would change nothing. */
export class NeedsYou extends Error {}
/** Only other work solves this, so the task goes back to who can change it. */
export class NeedsWork extends Error {}

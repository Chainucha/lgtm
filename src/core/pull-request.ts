import type { Then } from './landing.ts';

/** `other` is every result that is no clear answer, such as a cancelled check. It never counts as green. */
export type GithubCheck = { name: string; result: 'running' | 'good' | 'bad' | 'other' };

/** What GitHub says about a pull request. The words stay GitHub's own, so an answer that lgtm doesn't know is never taken for a good one. */
export type PullRequestNow = {
  state: string;
  /** The branch that it goes into. */
  base: string;
  head: string;
  isDraft: boolean;
  mergeable: string;
  mergeState: string;
  review: string;
  checks: GithubCheck[];
};

/** What lgtm makes of the work at origin. `back` needs other work, and `green` may be merged now. */
export type Seen =
  | { state: 'waits'; says: string; asks: boolean }
  | { state: 'back'; why: string }
  | { state: 'green' }
  | { state: 'merged' }
  | { state: 'closed' };

/** GitHub needs a moment to see a push, and longer to start its checks. */
const PUSH_SEEN_MS = 2 * 60_000;
const CHECKS_START_MS = 10 * 60_000;

const list = new Intl.ListFormat('en-GB');
const named = (checks: GithubCheck[], result: GithubCheck['result']) => checks.filter((check) => check.result === result).map(({ name }) => name);

type Known = { number: number; then: Then; approvedCommit: string | undefined; branch: string; into: string; /** Since when it is at origin, in ms. */ since: number };

export function judgePullRequest(now: PullRequestNow, { number, then, approvedCommit, branch, into, since }: Known, at: number): Seen {
  const waits = (says: string, asks = false): Seen => ({ state: 'waits', says, asks });
  const it = `Pull request #${number}`;
  if (now.state === 'CLOSED') return { state: 'closed' };
  // Somebody can change that on GitHub at any time.
  if (`origin/${now.base}` !== into) {
    return waits(now.state === 'MERGED' ? `${it} was merged into ${now.base}, and the work is not in ${into}. Send it back, or abandon the task` : `${it} goes into ${now.base} and not into ${into}. Change that on GitHub, or send it back`, true);
  }
  if (now.state === 'MERGED') return { state: 'merged' };
  if (now.state !== 'OPEN') return waits(`${it} is "${now.state}" on GitHub, and lgtm does not know what that means`, true);

  const clashes = now.mergeable === 'CONFLICTING';
  if (then !== 'checks') {
    return waits(clashes ? `${it} clashes with ${into}. Send it back, or solve it on GitHub` : `${it} waits until you merge it on GitHub`, true);
  }

  if (now.head !== approvedCommit) {
    return at - since < PUSH_SEEN_MS ? waits(`${it} waits until GitHub has the newest commit`)
      : waits(`${it} has commits that you did not approve here, so lgtm does not merge it. Merge it on GitHub, or send it back`, true);
  }
  const running = named(now.checks, 'running');
  if (running.length) return waits(`${it} waits for ${running.length === 1 ? 'one check' : `${running.length} checks`} on GitHub`);
  const bad = named(now.checks, 'bad');
  if (bad.length) return { state: 'back', why: `${list.format(bad)} failed on GitHub, in pull request #${number}` };
  if (clashes) return { state: 'back', why: `Pull request #${number} clashes with ${into}. Merge ${into} into ${branch}, solve it there and commit` };
  const unclear = named(now.checks, 'other');
  if (unclear.length) return waits(`${it} has a check without a clear result: ${list.format(unclear)}. Run it again on GitHub`, true);
  if (!now.checks.length) {
    return at - since < CHECKS_START_MS ? waits(`${it} waits until GitHub starts its checks`)
      : waits(`GitHub started no checks for pull request #${number}. Merge it on GitHub, or choose another merge strategy for new tasks`, true);
  }
  if (now.isDraft) return waits(`${it} is a draft. Mark it as ready on GitHub`, true);
  if (now.review === 'REVIEW_REQUIRED') return waits(`${it} needs a review on GitHub`, true);
  if (now.review === 'CHANGES_REQUESTED') return waits(`Somebody asked for changes in pull request #${number}. Send it back with what should be different`, true);
  if (now.mergeable === 'UNKNOWN' || now.mergeState === 'UNKNOWN') return waits(`${it} waits until GitHub knows whether it can be merged`);
  if (now.mergeable === 'MERGEABLE' && (now.mergeState === 'CLEAN' || now.mergeState === 'HAS_HOOKS')) return { state: 'green' };
  if (now.mergeState === 'BEHIND') return waits(`GitHub wants the newest ${into} in pull request #${number}. Send it back, and ask for that`, true);
  return waits(`GitHub does not let lgtm merge pull request #${number} and calls it "${now.mergeState}". Look at it there`, true);
}

/** What strangers can read on GitHub: the checks and nothing else, because your decisions can hold anything. */
export function pullRequestText(checks: string[]): string {
  const lines = checks.map((check) => `- ${check.split('\n')[0]}`);
  return lines.length ? `Checked on one computer, together with the main branch:\n\n${lines.join('\n')}\n` : 'The project file lists no checks, so nothing was checked before this.\n';
}

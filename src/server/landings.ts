import { type Landing, NeedsYou } from '../core/landing.ts';
import { landingOf } from '../core/loop.ts';
import { branchOf } from '../core/place.ts';
import { judgePullRequest, pullRequestText, type Seen } from '../core/pull-request.ts';
import type { PullRequest, Task } from '../core/task.ts';
import { git, mainBranch } from '../folders/copy.ts';
import { backToMain, bringMain, hasWork, type Merged, moveMain, newestMain, pushMain } from '../folders/merge.ts';
import { addressOf, fetchMain, push, saidBy } from '../folders/origin.ts';
import type { Github } from '../host/github.ts';

/** `away` means that the work is at origin and somebody or something there has to go on. */
export type Landed =
  | (Merged & { kept?: string })
  | { state: 'opened'; pullRequest: PullRequest }
  | { state: 'away'; did: string; says: string; asks: boolean; pullRequest?: PullRequest };

type Options = {
  folderOf: (project: string) => string;
  /** What the checks said when lgtm tested the work together with the main branch. */
  checksOf: (task: Task) => string[];
  github: Github;
  /** Gives "owner/name", or null when the address is not one of GitHub. */
  repositoryIn: (address: string) => string | null;
};

/** Brings approved work to the main branch, in the way that the task started with. */
export function createLandings({ folderOf, checksOf, github, repositoryIn }: Options) {
  const landingFor = (task: Task): Landing => landingOf(task.loop) ?? { kind: 'here' };

  async function openPullRequest(task: Task, approved: string, landing: Extract<Landing, { kind: 'pull-request' }>): Promise<Landed> {
    const project = folderOf(task.project);
    const branch = branchOf(task.id);
    const repository = await github.ready(await addressOf(project), null);
    await pushBranch(task, approved);
    const pullRequest = await github.open(repository, { branch, head: approved, into: await mainBranch(project), title: task.title, text: pullRequestText(checksOf(task)) });
    if (landing.then === 'open') return { state: 'opened', pullRequest };
    const it = `Pull request #${pullRequest.number}`;
    return {
      state: 'away', pullRequest, did: `${it} is open on GitHub`, asks: landing.then === 'you',
      says: landing.then === 'you' ? `${it} waits until you merge it on GitHub` : `${it} waits until GitHub starts its checks`,
    };
  }

  async function repositoryOf(task: Task): Promise<string> {
    const repository = repositoryIn(await addressOf(folderOf(task.project)));
    if (!repository) throw new NeedsYou('origin is no longer on github.com, so lgtm can not see the pull request');
    return repository;
  }

  async function pushBranch(task: Task, approved: string): Promise<void> {
    const branch = branchOf(task.id);
    const pushed = await push(folderOf(task.project), approved, branch);
    if (pushed.state === 'behind') throw new NeedsYou(`origin has other commits on ${branch}, and lgtm never overwrites them. Merge origin/${branch} into the task, or delete the branch at origin, and then try again`);
    if (pushed.state === 'refused') throw new NeedsYou(`origin does not take a push to ${branch}: ${pushed.why}. Allow it there, and then try again`);
  }

  async function lookAtPullRequest(task: Task, landing: Extract<Landing, { kind: 'pull-request' }>): Promise<Seen> {
    const { state, pullRequest, approvedCommit } = task;
    if (state.kind !== 'away' || !pullRequest) throw new Error(`Task ${task.id} has no pull request`);
    const project = folderOf(task.project);
    const now = await github.look(await repositoryOf(task), pullRequest.number);
    return judgePullRequest(now, { number: pullRequest.number, then: landing.then, approvedCommit, branch: branchOf(task.id), into: `origin/${await mainBranch(project)}`, since: state.since }, Date.now());
  }

  return {
    /** The main branch to test with. What would stop the landing later stops it here, before the long checks. */
    async mainFor(task: Task) {
      const landing = landingFor(task);
      const project = folderOf(task.project);
      if (landing.kind === 'pull-request') await github.ready(await addressOf(project), landing.then === 'checks' ? landing.how : null);
      return newestMain(project, landing);
    },

    /** Can run again after a crash at any point. */
    async land(task: Task, tested: string): Promise<Landed> {
      const landing = landingFor(task);
      const project = folderOf(task.project);
      const leave = async (landed: Landed) => {
        if (landed.state === 'merged' && task.place.kind === 'normal') await backToMain(task.place.folder, branchOf(task.id));
        return landed;
      };
      switch (landing.kind) {
        case 'here':
          return leave(await moveMain(project, tested));
        case 'push':
          return leave(await pushMain(project, tested));
        case 'branch': {
          await pushBranch(task, task.approvedCommit!);
          const branch = branchOf(task.id);
          return { state: 'away', did: `${branch} is at origin`, says: `${branch} is at origin and waits until you merge it into ${await mainBranch(project)}`, asks: true };
        }
        case 'pull-request':
          return openPullRequest(task, task.approvedCommit!, landing);
        default:
          return landing satisfies never;
      }
    },

    /** Looks at the work at origin and changes nothing there. */
    async look(task: Task): Promise<Seen> {
      const landing = landingFor(task);
      if (landing.kind === 'pull-request') return lookAtPullRequest(task, landing);
      const { name, commit } = await fetchMain(folderOf(task.project));
      if (await hasWork(folderOf(task.project), commit, task.approvedCommit!)) return { state: 'merged' };
      return { state: 'waits', says: `${branchOf(task.id)} is at origin and waits until you merge it into ${name}`, asks: true };
    },

    /** Merges the pull request when it is still green, unless the main branch at origin is not the one that was tested. You can send the work back meanwhile, and then it is not `wanted`. */
    async mergeThere(task: Task, isWanted: () => boolean): Promise<Seen | { state: 'moved'; into: string }> {
      const landing = landingFor(task);
      if (landing.kind !== 'pull-request') throw new Error('Only a pull request is merged at origin');
      const seen = await lookAtPullRequest(task, landing);
      if (seen.state !== 'green') return seen;
      const project = folderOf(task.project);
      const { name, commit } = await fetchMain(project);
      if (commit !== (await git(project, 'rev-parse', `${task.testedCommit!}^1`))) return { state: 'moved', into: `origin/${name}` };
      if (!isWanted()) return seen;
      const { number } = task.pullRequest!;
      const failed = await github.merge(await repositoryOf(task), number, landing.how, task.approvedCommit!).then(() => null, saidBy);
      // gh can fail after GitHub merged it, so only GitHub knows.
      const after = await lookAtPullRequest(task, landing);
      if (after.state !== 'green') return after;
      return failed === null ? { state: 'waits', says: `GitHub is merging pull request #${number}`, asks: false } : { state: 'waits', says: `GitHub did not merge pull request #${number}: ${failed}`, asks: true };
    },

    /** After a merge at origin main here follows, when nothing is in the way. It answers with where the work is. */
    async follow(task: Task): Promise<string> {
      const project = folderOf(task.project);
      const { name } = await fetchMain(project);
      const kept = await bringMain(project);
      if (task.place.kind === 'normal') await backToMain(task.place.folder, branchOf(task.id));
      const { number } = task.pullRequest ?? {};
      return `${number ? `Pull request #${number} is merged into` : 'The work is in'} ${name} at origin. ${kept === null ? `${name} on this computer has it too` : `${name} on this computer stays as it was, because ${kept}`}`;
    },
  };
}

export type Landings = ReturnType<typeof createLandings>;

import { isAtOrigin, type Landing, NeedsWork, NeedsYou } from '../core/landing.ts';
import { landingOf } from '../core/loop.ts';
import { branchOf } from '../core/place.ts';
import { judgePullRequest, pullRequestText, type Seen } from '../core/pull-request.ts';
import type { PullRequest, Task } from '../core/task.ts';
import { git, mainBranch, targetOf } from '../folders/copy.ts';
import { backToTarget, bringMain, goesAlong, has, hasWork, type Merged, moveTarget, newestTarget, pushMain, takenOff } from '../folders/merge.ts';
import { addressOf, fetchBranch, fetchMain, push, saidBy, stillMain } from '../folders/origin.ts';
import type { Github } from '../host/github.ts';

/** `away` means that the work is at origin and somebody or something there has to go on. */
export type Landed =
  | (Merged & { kept?: string })
  | { state: 'opened'; pullRequest: PullRequest }
  /** You abandoned the task meanwhile. `did` says what was at origin already by then. */
  | { state: 'stopped'; did?: string }
  | { state: 'away'; did: string; says: string; asks: boolean; pullRequest?: PullRequest };

/** The network can break off at any point, so what lgtm is about to push is saved before, and that it arrived after. */
export type Tell = (what: 'pushing' | 'pushed') => void;

type Options = {
  folderOf: (project: string) => string;
  /** What the checks said when lgtm tested the work together with its target. */
  checksOf: (task: Task) => string[];
  github: Github;
  /** Gives "owner/name", or null when the address is not one of GitHub. */
  repositoryIn: (address: string) => string | null;
};

/** Brings approved work to its target, in the way that the task started with. */
export function createLandings({ folderOf, checksOf, github, repositoryIn }: Options) {
  /** Another computer with lgtm can use the same number, so a branch that this task never pushed belongs to somebody else. */
  async function theirCommits({ id, project: name, wasAtOrigin, pushing = [] }: Task): Promise<Error> {
    const branch = branchOf(id);
    const project = folderOf(name);
    const there = await fetchBranch(project, branch);
    const hasOurs = there && (await Promise.all(pushing.map((commit) => has(project, there.commit, commit)))).some(Boolean);
    return wasAtOrigin || hasOurs
      ? new NeedsWork(`origin has other commits on ${branch}, and lgtm never overwrites them. Run "git fetch origin", merge origin/${branch} into ${branch} and commit`)
      : new NeedsYou(`origin already has a branch ${branch} with other commits, and this task did not push it. lgtm never overwrites it. Rename or delete it at origin, and then try again`);
  }

  /** Your yes was for the commits that the page named. More can be there since, or origin was never asked before. */
  async function refuseUnseen(task: Task, landing: Landing): Promise<void> {
    const idOf = (line: string) => line.split(' ')[0]!;
    const seen = (task.alongSeen ?? []).map(idOf);
    const unseen = (await goesAlong(folderOf(task.project), task.approvedCommit!, await targetFor(task), landing, task.base)).filter((line) => !seen.some((id) => idOf(line).startsWith(id) || id.startsWith(idOf(line))));
    if (!unseen.length) return;
    const others = `${unseen.length === 1 ? 'Another commit' : `${unseen.length} other commits`} would go to origin with this work, and the page did not name ${unseen.length === 1 ? 'it' : 'them'} before your yes: ${unseen.slice(0, 5).join('; ')}${unseen.length > 5 ? ' and more' : ''}`;
    throw new NeedsYou(`${others}. Push ${unseen.length === 1 ? 'it' : 'them'} yourself${isAtOrigin(landing) ? '' : ' or take that off main'}, and then try again${isAtOrigin(landing) ? '. Or send the work back, and the page names them before your next yes' : ''}`);
  }

  const targetFor = (task: Task): Promise<string> => targetOf(folderOf(task.project), task);
  const landingFor = (task: Task): Landing => landingOf(task.loop) ?? { kind: 'here' };

  /** You can take commits off your own branch while a task stands on them. */
  async function refuseTakenOff({ base, approvedCommit }: Task, project: string, { into, commit }: { into: string; commit: string }): Promise<void> {
    const gone = base === undefined ? null : await takenOff(project, base, approvedCommit!, commit);
    if (!gone) return;
    const { from, commits } = gone;
    const many = commits.length !== 1;
    const [them, id] = [many ? 'them' : 'it', from.slice(0, 12)];
    throw new NeedsYou(`${into} does not have ${many ? `${commits.length} commits` : 'a commit'} that this task stands on, and the merge would bring ${them} there: ${commits.slice(0, 5).join('; ')}${commits.length > 5 ? ' and more' : ''}. `
      + `To leave ${them} out, try again and ask for this change: run "git rebase --onto ${into} ${id}" on the task's branch. You then check the work once more. `
      + `To have ${them} in ${into}, run "git merge ${id}" on ${into} yourself, and then try again`);
  }

  async function openPullRequest(task: Task, approved: string, landing: Extract<Landing, { kind: 'pull-request' }>, isWanted: () => boolean, tell: Tell): Promise<Landed> {
    const project = folderOf(task.project);
    const branch = branchOf(task.id);
    const into = await targetFor(task);
    await stillMain(project, into);
    const repository = await github.ready(await addressOf(project), null);
    if (!isWanted()) return { state: 'stopped' };
    await pushBranch(task, approved, tell);
    if (!isWanted()) return { state: 'stopped', did: `${branch} is at origin, without a pull request` };
    const pullRequest = await github.open(repository, { branch, head: approved, into, title: task.title, text: pullRequestText(checksOf(task)) });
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

  async function pushBranch(task: Task, approved: string, tell: Tell): Promise<void> {
    const branch = branchOf(task.id);
    tell('pushing');
    const pushed = await push(folderOf(task.project), approved, branch);
    if (pushed.state === 'behind') throw await theirCommits(task);
    if (pushed.state === 'refused') throw new NeedsYou(`origin does not take a push to ${branch}: ${pushed.why}. Allow it there, and then try again`);
    tell('pushed');
  }

  async function lookAtPullRequest(task: Task, landing: Extract<Landing, { kind: 'pull-request' }>): Promise<Seen> {
    const { state, pullRequest, approvedCommit } = task;
    if (state.kind !== 'away' || !pullRequest) throw new Error(`Task ${task.id} has no pull request`);
    const now = await github.look(await repositoryOf(task), pullRequest.number);
    return judgePullRequest(now, { number: pullRequest.number, then: landing.then, approvedCommit, branch: branchOf(task.id), into: `origin/${await targetFor(task)}`, since: state.since }, Date.now());
  }

  async function leaveFolder(task: Task): Promise<void> {
    if (task.place.kind === 'normal') await backToTarget(task.place.folder, branchOf(task.id), await targetFor(task));
  }

  return {
    /** The target to test with. What would stop the landing later stops it here, before the long checks. */
    async targetFor(task: Task) {
      const landing = landingFor(task);
      const project = folderOf(task.project);
      if (landing.kind === 'pull-request') await github.ready(await addressOf(project), landing.then === 'checks' ? landing.how : null);
      const target = await targetFor(task);
      const newest = await newestTarget(project, target, landing);
      if (landing.kind === 'here') {
        if (target !== (await mainBranch(project))) await refuseTakenOff(task, project, newest);
        return newest;
      }
      await refuseUnseen(task, landing);
      if (isAtOrigin(landing)) {
        const there = await fetchBranch(project, branchOf(task.id));
        if (there && !(await has(project, task.approvedCommit!, there.commit))) throw await theirCommits(task);
      }
      return newest;
    },

    /** Can run again after a crash at any point. The network can be slow, and you can abandon the task meanwhile, so it asks `isWanted` before each step that nobody can undo. It tells when it pushes the task's branch, before and after. */
    async land(task: Task, tested: string, isWanted: () => boolean, tell: Tell): Promise<Landed> {
      const landing = landingFor(task);
      const project = folderOf(task.project);
      const into = await targetFor(task);
      const leave = async (landed: Landed) => {
        if (landed.state === 'merged' || landed.state === 'opened') await leaveFolder(task);
        return landed;
      };
      switch (landing.kind) {
        case 'here':
          return leave(await moveTarget(project, into, tested));
        case 'push':
          return leave(await pushMain(project, into, tested, isWanted));
        case 'branch': {
          await stillMain(project, into);
          if (!isWanted()) return { state: 'stopped' };
          await pushBranch(task, task.approvedCommit!, tell);
          const branch = branchOf(task.id);
          return { state: 'away', did: `${branch} is at origin`, says: `${branch} is at origin and waits until you merge it into ${into}`, asks: true };
        }
        case 'pull-request':
          return leave(await openPullRequest(task, task.approvedCommit!, landing, isWanted, tell));
        default:
          return landing satisfies never;
      }
    },

    /** Your normal folder must not stay on the branch of a task that ended, because the next one would begin there. Only for an ended task, because somebody works in it otherwise. */
    leave: leaveFolder,

    /** Looks at the work at origin and changes nothing there. */
    async look(task: Task): Promise<Seen> {
      const landing = landingFor(task);
      if (landing.kind === 'pull-request') return lookAtPullRequest(task, landing);
      const project = folderOf(task.project);
      const into = await targetFor(task);
      const { commit } = (await fetchBranch(project, into)) ?? (await fetchMain(project, into));
      if (await hasWork(project, commit, task.approvedCommit!)) return { state: 'merged' };
      await stillMain(project, into);
      return { state: 'waits', says: `${branchOf(task.id)} is at origin and waits until you merge it into ${into}`, asks: true };
    },

    /** Merges the pull request when it is still green, unless the main branch at origin is not the one that was tested. You can send the work back meanwhile, and then it is not `wanted`. */
    async mergeThere(task: Task, isWanted: () => boolean): Promise<Seen | { state: 'moved'; into: string }> {
      const landing = landingFor(task);
      if (landing.kind !== 'pull-request') throw new Error('Only a pull request is merged at origin');
      const seen = await lookAtPullRequest(task, landing);
      if (seen.state !== 'green') return seen;
      const project = folderOf(task.project);
      const { name, commit } = await fetchMain(project, await targetFor(task));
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
      const name = await targetFor(task);
      await fetchBranch(project, name);
      const kept = await bringMain(project, name);
      const { number } = task.pullRequest ?? {};
      return `${number ? `Pull request #${number} is merged into` : 'The work is in'} ${name} at origin. ${kept === null ? `${name} on this computer has it too` : `${name} on this computer stays as it was, because ${kept}`}`;
    },
  };
}

export type Landings = ReturnType<typeof createLandings>;

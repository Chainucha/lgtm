import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { z } from 'zod';
import { type How, NeedsYou } from '../core/landing.ts';
import type { GithubCheck, PullRequestNow } from '../core/pull-request.ts';
import type { PullRequest } from '../core/task.ts';
import { NO_WINDOWS, saidBy } from '../folders/origin.ts';

const LIMIT_MS = 60_000;

/** Runs GitHub's own program and gives what it prints. */
export type Gh = (args: string[]) => Promise<string>;
export const gh: Gh = async (args) =>
  (await promisify(execFile)('gh', args, { windowsHide: true, timeout: LIMIT_MS, maxBuffer: 16 * 1024 * 1024, env: { ...process.env, ...NO_WINDOWS } })).stdout;

/** "owner/name", or null when the address is not one of github.com. */
export function repositoryIn(address: string): string | null {
  const found = /^(?:https?:\/\/(?:[^/@]+@)?|ssh:\/\/(?:[^/@]+@)?|(?:[^/@:]+@))(?:ssh\.)?github\.com(?::\d+\/|[/:])([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/i.exec(address.trim());
  return found ? `${found[1]}/${found[2]}` : null;
}

const access = z.object({ viewerPermission: z.string(), isArchived: z.boolean(), mergeCommitAllowed: z.boolean(), squashMergeAllowed: z.boolean(), rebaseMergeAllowed: z.boolean() });
const listed = z.array(z.object({ number: z.int(), url: z.url({ protocol: /^https$/ }), state: z.string(), headRefOid: z.string(), isCrossRepository: z.boolean() }));
/** GitHub has two kinds of checks. The older one is only a name with a state. */
const oneCheck = z.object({
  name: z.string().optional(), workflowName: z.string().nullish(), detailsUrl: z.string().nullish(), status: z.string().optional(), conclusion: z.string().nullish(), startedAt: z.string().nullish(),
  context: z.string().optional(), state: z.string().optional(),
});
const runs = z.array(z.object({ databaseId: z.int(), event: z.string() }));
const viewed = z.object({
  state: z.string(), baseRefName: z.string(), headRefOid: z.string(), isDraft: z.boolean(), mergeable: z.string(), mergeStateStatus: z.string(), reviewDecision: z.string().nullish(),
  statusCheckRollup: z.array(oneCheck).nullish(),
});

const GOOD = ['SUCCESS', 'NEUTRAL', 'SKIPPED'];
const BAD = ['FAILURE', 'ERROR', 'TIMED_OUT', 'STARTUP_FAILURE'];
const RUNNING = ['QUEUED', 'IN_PROGRESS', 'WAITING', 'PENDING', 'REQUESTED', 'EXPECTED'];
function resultOf({ status, conclusion, state }: z.infer<typeof oneCheck>): GithubCheck['result'] {
  const word = (state ?? (status === 'COMPLETED' ? conclusion : status)) || '';
  return GOOD.includes(word) ? 'good' : BAD.includes(word) ? 'bad' : RUNNING.includes(word) ? 'running' : 'other';
}

type Listed = z.infer<typeof oneCheck>;
const nameOf = (one: Listed) => one.name ?? one.context ?? 'A check without a name';
const checkKey = (one: Listed) => JSON.stringify([one.workflowName ?? '', nameOf(one)]);
/** The run of a workflow that a check belongs to. A check of another service has none. */
const runOf = ({ detailsUrl }: Listed) => /\/actions\/runs\/(\d+)/.exec(detailsUrl ?? '')?.[1];

/** Two runs of one workflow with the same check in them. Often one is for the push and one for the pull request, and then both count. */
function ranTwice(checks: Listed[]): boolean {
  const seen = new Map<string, string | undefined>();
  return checks.some((one) => {
    const key = checkKey(one);
    if (seen.has(key) && seen.get(key) !== runOf(one)) return true;
    seen.set(key, runOf(one));
    return false;
  });
}

/** GitHub lists a check that ran twice two times. Only the newest run for each event counts, and a run that did not start yet is the newest. */
function newestOf(checks: Listed[], eventOf: Map<string, string>): GithubCheck[] {
  const newest = new Map<string, { at: string; check: GithubCheck }>();
  for (const one of checks) {
    const check = { name: nameOf(one), result: resultOf(one) };
    const isWaiting = !one.startedAt || one.startedAt.startsWith('0001');
    const at = isWaiting && check.result === 'running' ? '9999' : (one.startedAt ?? '');
    const run = runOf(one);
    // A run whose event nobody knows stands for itself, so it never hides another one.
    const key = `${checkKey(one)} ${run === undefined ? '' : (eventOf.get(run) ?? run)}`;
    const known = newest.get(key);
    // Two that began at the same time can be two different ones, so then the worse one counts.
    if (!known || at > known.at || (at === known.at && known.check.result === 'good')) newest.set(key, { at, check });
  }
  return [...newest.values()].map(({ check }) => check);
}

export function createGithub(run: Gh = gh) {
  async function ask<T>(shape: z.ZodType<T>, args: string[]): Promise<T> {
    return shape.parse(JSON.parse(await run(args)));
  }

  return {
    /** Looks before the long checks whether lgtm could open a pull request here, and merge it with `how`. */
    async ready(address: string, how: How | null): Promise<string> {
      const repository = repositoryIn(address);
      if (!repository) throw new NeedsYou('origin is not on github.com, so lgtm can not open a pull request. Choose "Push the branch only" in Settings for new tasks');
      let may: z.infer<typeof access>;
      try {
        may = await ask(access, ['repo', 'view', repository, '--json', Object.keys(access.shape).join(',')]);
      } catch (error) {
        if ((error as { code?: unknown }).code === 'ENOENT') throw new NeedsYou('The program gh is not on this computer. Install it from cli.github.com, run "gh auth login", and then try again');
        const said = saidBy(error);
        if (/gh auth login|HTTP 401|Bad credentials/i.test(said)) throw new NeedsYou('gh is not signed in to GitHub. Run "gh auth login" in a terminal, and then try again');
        if (/Could not resolve to a Repository/i.test(said)) throw new NeedsYou(`Your account in gh can not see ${repository}. Run "gh auth status" to see which account it is`);
        throw new Error(`GitHub did not answer: ${said}`);
      }
      if (may.isArchived || !['WRITE', 'MAINTAIN', 'ADMIN'].includes(may.viewerPermission)) throw new NeedsYou(`Your account in gh may not write to ${repository}`);
      const allowed: Record<How, boolean> = { merge: may.mergeCommitAllowed, squash: may.squashMergeAllowed, rebase: may.rebaseMergeAllowed };
      if (how && !allowed[how]) throw new NeedsYou(`${repository} does not allow "${how}" for pull requests. Allow it on GitHub and try again, or choose another way in Settings for new tasks`);
      return repository;
    },

    /** Opens the pull request, or finds the one that is open or merged already. So it can run again after a crash. */
    async open(repository: string, { branch, head, into, title, text }: { branch: string; head: string; into: string; title: string; text: string }): Promise<PullRequest> {
      const find = async () => {
        // Somebody's fork can have a branch with the same name.
        const all = (await ask(listed, ['pr', 'list', '--repo', repository, '--head', branch, '--base', into, '--state', 'all', '--json', Object.keys(listed.element.shape).join(',')])).filter((one) => !one.isCrossRepository);
        const found = all.find(({ state }) => state === 'OPEN') ?? all.find(({ state, headRefOid }) => state === 'MERGED' && headRefOid === head);
        return found && { number: found.number, url: found.url };
      };
      const known = await find();
      if (known) return known;
      const failed = await run(['pr', 'create', '--repo', repository, '--base', into, '--head', branch, `--title=${title}`, `--body=${text}`]).then(() => null, (error: unknown) => error);
      // gh can fail after GitHub opened it, so only GitHub knows.
      const opened = await find();
      if (!opened) throw new Error(`GitHub did not open a pull request: ${failed ? saidBy(failed) : 'it does not list the new one'}`);
      return opened;
    },

    async look(repository: string, number: number): Promise<PullRequestNow> {
      const now = await ask(viewed, ['pr', 'view', String(number), '--repo', repository, '--json', Object.keys(viewed.shape).join(',')]);
      const checks = now.statusCheckRollup ?? [];
      const known = ranTwice(checks) ? await ask(runs, ['run', 'list', '--repo', repository, '--commit', now.headRefOid, '--limit', '100', '--json', Object.keys(runs.element.shape).join(',')]) : [];
      return {
        state: now.state, base: now.baseRefName, head: now.headRefOid, isDraft: now.isDraft, mergeable: now.mergeable, mergeState: now.mergeStateStatus, review: now.reviewDecision ?? '',
        checks: newestOf(checks, new Map(known.map(({ databaseId, event }) => [String(databaseId), event]))),
      };
    },

    /** Merges only when the pull request still ends at `head`. It never uses the rights of an owner to get past a rule. */
    async merge(repository: string, number: number, how: How, head: string): Promise<void> {
      await run(['pr', 'merge', String(number), '--repo', repository, `--${how}`, '--match-head-commit', head]);
    },
  };
}
export type Github = ReturnType<typeof createGithub>;

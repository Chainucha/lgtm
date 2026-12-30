import { execFileSync } from 'node:child_process';
import type { Gh } from './github.ts';

type Opened = { number: number; url: string; state: string; branch: string; base: string; title: string; body: string; head: string; isCrossRepository: boolean };
type Look = { isDraft: boolean; mergeable: string; mergeStateStatus: string; reviewDecision: string; statusCheckRollup: object[] };

const git = (server: string, ...args: string[]) => execFileSync('git', ['-C', server, '-c', 'user.name=GitHub', '-c', 'user.email=github@example.com', ...args], { encoding: 'utf8' }).trim();
export const CHECK = { __typename: 'CheckRun', name: 'Tests', workflowName: 'CI', status: 'COMPLETED', conclusion: 'SUCCESS', startedAt: '2026-12-30T10:00:00Z' };

/** Answers like gh for one repository, on top of a bare one on this computer. Nothing leaves it. */
export function fakeGithub(server: string) {
  const all: Opened[] = [];
  const calls: string[][] = [];
  const look: Look = { isDraft: false, mergeable: 'MERGEABLE', mergeStateStatus: 'CLEAN', reviewDecision: '', statusCheckRollup: [CHECK] };
  /** The event of each run, by its id. */
  const runs: { databaseId: number; event: string }[] = [];
  const access = { viewerPermission: 'WRITE', isArchived: false, mergeCommitAllowed: true, squashMergeAllowed: true, rebaseMergeAllowed: true };
  const tip = (branch: string) => git(server, 'rev-parse', `refs/heads/${branch}`);
  const headOf = (one: Opened) => (one.state === 'OPEN' ? tip(one.branch) : one.head);
  const value = (args: string[], name: string) => args.find((arg) => arg.startsWith(`${name}=`))?.slice(name.length + 1) ?? args[args.indexOf(name) + 1]!;

  function merge(number: number): void {
    const one = all.find((other) => other.number === number)!;
    one.head = tip(one.branch);
    const tree = git(server, 'merge-tree', '--write-tree', one.base, one.head).split('\n')[0]!;
    git(server, 'update-ref', `refs/heads/${one.base}`, git(server, 'commit-tree', tree, '-p', one.base, '-p', one.head, '-m', `Merge pull request #${number}`));
    one.state = 'MERGED';
  }

  /** Set to make the next call of a kind fail, before or after GitHub did it. */
  const fail: { on?: string; after?: boolean; with: string } = { with: 'connection reset' };
  const gh: Gh = async (args) => {
    calls.push(args);
    const kind = args.slice(0, 2).join(' ');
    const fails = fail.on === kind;
    const error = () => Object.assign(new Error('Command failed: gh'), { stderr: fail.with });
    if (fails) delete fail.on;
    if (fails && !fail.after) throw error();
    const answer = (() => {
      switch (kind) {
        case 'repo view':
          return JSON.stringify(access);
        case 'pr list':
          return JSON.stringify(all.filter(({ branch, base }) => branch === value(args, '--head') && base === value(args, '--base')).map((one) => ({ ...one, headRefOid: headOf(one) })));
        case 'pr create': {
          const branch = value(args, '--head');
          const number = all.length + 1;
          all.push({ number, url: `https://github.com/me/shop/pull/${number}`, state: 'OPEN', branch, base: value(args, '--base'), title: value(args, '--title'), body: value(args, '--body'), head: tip(branch), isCrossRepository: false });
          return all.at(-1)!.url;
        }
        case 'pr view': {
          const one = all.find(({ number }) => number === Number(args[2]))!;
          return JSON.stringify({ ...look, state: one.state, baseRefName: one.base, headRefOid: headOf(one) });
        }
        case 'run list':
          return JSON.stringify(runs);
        case 'pr merge': {
          const one = all.find(({ number }) => number === Number(args[2]))!;
          if (headOf(one) !== value(args, '--match-head-commit')) throw Object.assign(new Error(), { stderr: 'Head branch was modified' });
          merge(one.number);
          return '';
        }
        default:
          throw new Error(`Nothing should call gh ${kind}`);
      }
    })();
    if (fails) throw error();
    return answer;
  };
  return { gh, all, calls, look, runs, access, fail, merge, count: (kind: string) => calls.filter((args) => args.slice(0, 2).join(' ') === kind).length };
}

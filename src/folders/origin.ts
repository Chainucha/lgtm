import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { NeedsYou } from '../core/landing.ts';
import { git, gitSays, mainBranch } from './copy.ts';

const run = promisify(execFile);
const LIMIT_MS = 60_000;
/** A push can run a hook of the project first. */
const PUSH_LIMIT_MS = 5 * 60_000;
/** Nobody sits in front of lgtm, so a sign-in window would only hang. */
export const NO_WINDOWS = { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', SSH_ASKPASS_REQUIRE: 'never', GH_PROMPT_DISABLED: '1' };

type Failed = { code?: unknown; stdout?: string; stderr?: string; killed?: boolean; message?: string };
/** An address can hold a password, and what lgtm says ends up in the history. */
const withoutPasswords = (text: string) => text.replaceAll(/\/\/[^/@\s]+@/g, '//');
/** The last words of a program, without the command. */
export function saidBy(error: unknown): string {
  const { stdout, stderr, killed, message } = error as Failed;
  if (killed) return 'it took too long';
  const lines = (stderr || stdout || message || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  return withoutPasswords(lines.slice(-3).join(' ')).slice(0, 400);
}

const call = async (project: string, timeout: number, ...args: string[]) =>
  (await run('git', ['-C', project, ...args], { windowsHide: true, timeout, env: { ...process.env, ...NO_WINDOWS } })).stdout;

/** The same place can have an address for https and one for ssh. */
export const placeOf = (address: string) => address.trim().replace(/^\w+:\/\//, '').replace(/^[^/@]+@/, '').replace(/^ssh\.github\.com/i, 'github.com').replace(/^([^/:]+):(?:\d+\/)?(?=[^\\/])/, '$1/').replace(/(\.git)?\/*$/, '').toLowerCase();

export async function addressOf(project: string): Promise<string> {
  const address = await gitSays(project, 'remote', 'get-url', 'origin');
  if (!address) throw new NeedsYou('This project has no origin, so lgtm can not push. Add it with "git remote add origin", and then try again');
  // lgtm looks at one place for what it pushed, so it must push there and nowhere else.
  const pushed = (await git(project, 'remote', 'get-url', '--push', '--all', 'origin')).split(/\r?\n/);
  if (pushed.some((one) => placeOf(one) !== placeOf(address))) throw new NeedsYou('origin pushes to another address than it reads from, so lgtm does not push there. Look at "git remote -v", make both the same, and then try again');
  return address;
}

export type AtOrigin = { name: string; ref: string; commit: string };

/** A branch at origin as this computer saw it last. It asks nobody, so a page can use it. */
export async function lastSeen(project: string, name: string): Promise<AtOrigin | null> {
  const ref = `refs/remotes/origin/${name}`;
  const commit = await gitSays(project, 'rev-parse', '--verify', '--quiet', ref);
  return commit ? { name, ref, commit } : null;
}

/** Asks origin for the newest commit of a branch that lgtm may push to, or null when origin does not have it. */
export async function fetchBranch(project: string, name: string): Promise<AtOrigin | null> {
  await addressOf(project);
  return readBranch(project, name);
}

/** The same for work that only begins there. Your own branches stay as they are. */
export async function readBranch(project: string, name: string): Promise<AtOrigin | null> {
  const ref = `refs/remotes/origin/${name}`;
  try {
    await call(project, LIMIT_MS, 'fetch', '--no-tags', 'origin', `+refs/heads/${name}:${ref}`);
  } catch (error) {
    const said = saidBy(error);
    if (said.includes("couldn't find remote ref")) return null;
    throw new Error(`origin did not answer: ${said}`);
  }
  return { name, ref, commit: await git(project, 'rev-parse', ref) };
}

/** Work goes to origin only because its target was the main branch when the task started. Another branch can be that by now. */
export async function stillMain(project: string, target: string): Promise<void> {
  const name = await mainBranch(project);
  if (name !== target) {
    throw new NeedsYou(`This task goes to ${target} at origin, but ${name} counts as the main branch there now. If that is wrong, run "git remote set-head origin ${target}", and then try again. If it is right, merge the task's branch yourself and abandon this task`);
  }
}

/** Asks origin for the main branch, which is the target of the task. */
export async function fetchMain(project: string, target: string): Promise<AtOrigin> {
  await stillMain(project, target);
  const main = await fetchBranch(project, target);
  if (!main) throw new NeedsYou(`origin has no branch ${target} yet. Push it once yourself, and then try again`);
  return main;
}

/** `behind` means that origin has commits on this branch that are not in what lgtm pushed. `refused` means that origin does not take it. */
export type Pushed = { state: 'pushed' | 'behind' } | { state: 'refused'; why: string };

/**
 * Pushes one commit to one branch, by its id, and nothing that your Git settings would add. It never forces, so it can only add to what is there.
 * With `onlyOn`, a commit that is in what lgtm pushes, origin takes it only while the branch is still exactly there. A commit that somebody took off it meanwhile would come back otherwise.
 */
export async function push(project: string, commit: string, branch: string, onlyOn?: string): Promise<Pushed> {
  try {
    await call(project, PUSH_LIMIT_MS, 'push', '--porcelain', '--no-follow-tags', '--recurse-submodules=no', ...(onlyOn ? [`--force-with-lease=refs/heads/${branch}:${onlyOn}`] : []), 'origin', `${commit}:refs/heads/${branch}`);
    return { state: 'pushed' };
  } catch (error) {
    const line = (error as Failed).stdout?.split(/\r?\n/).find((one) => one.startsWith('!'));
    if (line?.includes('[remote rejected]')) return { state: 'refused', why: withoutPasswords(line.split('\t').at(-1)!.replace('[remote rejected]', '').trim().replace(/^\(|\)$/g, '')) };
    if (line?.includes('[rejected]')) return { state: 'behind' };
    throw new Error(`The push did not work: ${saidBy(error)}`);
  }
}

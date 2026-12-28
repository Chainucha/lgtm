import { execFile, spawn } from 'node:child_process';
import { existsSync, openSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { lgtmIsRunning, pageUrl } from '../address.ts';
import { HOME, PORT } from '../config.ts';

// Orca installs this folder without packages, so this file and what it imports use only Node.

const ROUND_MS = 5_000;

/** The part of Orca's worker API that lgtm uses. */
type Orca = {
  commands: { register(id: string, run: () => Promise<void>): void };
  host: { call(method: 'statusBar.update', change: { id: string; visible: boolean }): Promise<unknown> };
  log(message: string): void;
};
type Place = { home: string; port: number; open: (url: string) => Promise<unknown> };

const run = promisify(execFile);

function openInBrowser(url: string): Promise<unknown> {
  if (process.platform === 'win32') return run('rundll32', ['url.dll,FileProtocolHandler', url]);
  return run(process.platform === 'darwin' ? 'open' : 'xdg-open', [url]);
}

/** Says whether the page was opened. */
export async function openPage({ home, port, open }: Place): Promise<boolean> {
  if (!(await lgtmIsRunning(port))) return false;
  try {
    await open(pageUrl(readFileSync(join(home, 'token'), 'utf8').trim(), port));
    return true;
  } catch {
    // The error holds the address with the token, so it goes nowhere.
    return false;
  }
}

/** Orca starts a plugin as Node with its own program, which has the name of the orca command too. */
export function serverEnvironment(env: NodeJS.ProcessEnv, orca = process.execPath): NodeJS.ProcessEnv {
  const { ELECTRON_RUN_AS_NODE: _, ...rest } = env;
  const command = join(dirname(orca), 'resources', 'bin');
  return existsSync(command) ? { ...rest, PATH: `${command}${delimiter}${env.PATH ?? ''}` } : rest;
}

/** Starts lgtm with the command that `npm run setup` added. It goes on when Orca closes or the plugin is renewed, so a task is not cut off. */
function startServer(home: string): void {
  const log = openSync(join(home, 'server.log'), 'w');
  // The command is a script on Windows, which only a shell can start. With detached, every program that lgtm starts would open a window there.
  const server = spawn('lgtm serve', { shell: true, windowsHide: true, detached: process.platform !== 'win32', cwd: homedir(), stdio: ['ignore', log, log], env: serverEnvironment(process.env) });
  server.on('error', () => {});
  server.unref();
}

/** Says whether it started lgtm. Without its folder lgtm was never set up here. */
export async function startLgtm({ home, port, start }: { home: string; port: number; start: (home: string) => void }): Promise<boolean> {
  if (!existsSync(home) || (await lgtmIsRunning(port))) return false;
  start(home);
  return true;
}

/** Calls `show` when lgtm starts or stops, and once at the beginning. Gives back how to stop looking. */
export function watchLgtm(port: number, show: (live: boolean) => Promise<unknown>, every = ROUND_MS): () => void {
  let shown: boolean | undefined;
  let stopped = false;
  let next: NodeJS.Timeout | undefined;
  async function round() {
    const live = await lgtmIsRunning(port);
    if (stopped) return;
    // When Orca refuses, `shown` stays as it was and the next round tries again.
    if (live !== shown) await show(live).then(() => void (shown = live), () => {});
    if (!stopped) next = setTimeout(round, every);
  }
  void round();
  return () => {
    stopped = true;
    clearTimeout(next);
  };
}

let stopWatching = () => {};

export default function activate(orca: Orca): void {
  // Orca shows whatever a command gives back, so this one gives back nothing.
  orca.commands.register('open-in-browser', async () => {
    if (!(await openPage({ home: HOME, port: PORT, open: openInBrowser }))) orca.log('The page of lgtm did not open.');
  });
  // Once only, so that lgtm stays off after you stopped it.
  startLgtm({ home: HOME, port: PORT, start: startServer }).catch((error: Error) => orca.log(`lgtm did not start. ${error.message}`));
  stopWatching = watchLgtm(PORT, (live) => orca.host.call('statusBar.update', { id: 'open', visible: live }));
}

export function deactivate(): void {
  stopWatching();
}

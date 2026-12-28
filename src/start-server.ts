import { spawn } from 'node:child_process';
import { existsSync, openSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';

/** Orca ends all that a terminal started when you close it. So a terminal leaves this file, and the plugin starts lgtm. */
const asked = (home: string) => join(home, 'start');
export const askToStart = (home: string) => writeFileSync(asked(home), '');
/** Says whether someone asked, and forgets it. */
export function takeAsk(home: string): boolean {
  try {
    rmSync(asked(home));
    return true;
  } catch {
    return false;
  }
}

/** Orca starts a plugin as Node with its own program, which has the name of the orca command too. */
export function serverEnvironment(env: NodeJS.ProcessEnv, orca = process.execPath): NodeJS.ProcessEnv {
  const { ELECTRON_RUN_AS_NODE: _, ...rest } = env;
  const command = join(dirname(orca), 'resources', 'bin');
  return existsSync(command) ? { ...rest, PATH: `${command}${delimiter}${env.PATH ?? ''}` } : rest;
}

/** Starts lgtm with the command that `npm run setup` added. It goes on when the program that started it ends, so a task is not cut off. */
export function startServer(home: string): void {
  const log = openSync(join(home, 'server.log'), 'w');
  // The command is a script on Windows, which only a shell can start. With detached, every program that lgtm starts would open a window there.
  const server = spawn('lgtm serve', { shell: true, windowsHide: true, detached: process.platform !== 'win32', cwd: homedir(), stdio: ['ignore', log, log], env: serverEnvironment(process.env) });
  server.on('error', () => {});
  server.unref();
}

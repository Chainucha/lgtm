import { type ChildProcess, spawn } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, statSync, writeSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { START_MS } from './address.ts';

const commandOf = (orca: string) => join(orca, 'resources', 'bin');

/**
 * Only a terminal of Orca has the folder of the orca command in its PATH. Orca starts a plugin as Node with its own program,
 * which has the name of that command too, so there the folder goes first.
 */
export function serverEnvironment(env: NodeJS.ProcessEnv, orca = process.execPath): NodeJS.ProcessEnv {
  const path = Object.entries(env).find(([name]) => /^path$/i.test(name))?.[1] ?? '';
  const rest = Object.fromEntries(Object.entries(env).filter(([name]) => !/^(ELECTRON_RUN_AS_NODE|path)$/i.test(name)));
  const own = commandOf(dirname(orca));
  if (existsSync(own)) return { ...rest, PATH: `${own}${delimiter}${path}` };
  const installed = [env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs', 'orca'), env.ProgramFiles && join(env.ProgramFiles, 'orca')];
  const found = installed.flatMap((folder) => folder || []).map(commandOf).find((folder) => existsSync(folder) && !path.split(delimiter).includes(folder));
  return { ...rest, PATH: [path, ...(found ? [found] : [])].join(delimiter) };
}

const START_LINE = '--- lgtm starts, ';
const LAST_LINES = 25;
/** What a start prints that finds lgtm running. */
export const RUNS = 'lgtm is already running.';

/** The time in the last of those lines. An old log has none, and then it is no number. */
function lastStart(file: string): number {
  // Not as one text, because a log can be longer than Node allows for that.
  const log = readFileSync(file);
  const at = log.lastIndexOf(START_LINE) + START_LINE.length;
  return Date.parse(log.toString('utf8', at, at + new Date().toISOString().length));
}

/** Opens the file that gets what lgtm prints. The one of the last run stays as server.log.1, because it can say why lgtm crashed. */
function openLog(home: string): number {
  mkdirSync(home, { recursive: true });
  const file = join(home, 'server.log');
  try {
    // A start within the last minute can go on beside this one, or be a crash that two quick tries must not push out.
    if (statSync(file, { throwIfNoEntry: false })?.size && !(Date.now() - lastStart(file) <= START_MS)) renameSync(file, `${file}.1`);
  } catch {
    // Another program reads it. Then this start goes on in the same file.
  }
  const log = openSync(file, 'a');
  writeSync(log, `${START_LINE}${new Date().toISOString()}\n`);
  return log;
}

/** What the last start printed at the end, without the token. One that only found another start says nothing about why that one failed. */
export function endOfLog(home: string): string {
  const read = (name: string) => (existsSync(join(home, name)) ? readFileSync(join(home, name), 'utf8') : '');
  const token = read('token').trim();
  const log = stripVTControlCharacters(token ? read('server.log').replaceAll(token, '[token]') : read('server.log'));
  // The first line of each is the time of the start.
  const starts = log.split(START_LINE).slice(1).map((start) => start.trim().split(/\r?\n/).slice(1).slice(-LAST_LINES).join('\n'));
  return starts.findLast((said) => said !== RUNS) ?? '';
}

/**
 * Starts lgtm with the command that `npm run setup` added, because the plugin has no packages, or with this one. It goes on when the program that started it ends, so a task is not cut off.
 * On Windows that takes a shell: Node ends the programs it started itself, and not those that they start. With detached, every program that lgtm starts would open a window.
 */
export function startServer(home: string, command?: string[]): ChildProcess {
  const log = openLog(home);
  const isWindows = process.platform === 'win32';
  const env = serverEnvironment(process.env);
  // The shell reads each part from a variable, so no sign in a path means something to it.
  const parts = Object.fromEntries((command ?? []).map((part, i) => [`LGTMS_COMMAND_${i}`, part]));
  const line = Object.keys(parts).map((name) => (isWindows ? `"%${name}%"` : `"$${name}"`)).join(' ') || 'lgtm serve';
  const server = spawn(line, { shell: true, windowsHide: true, detached: !isWindows, cwd: homedir(), stdio: ['ignore', log, log], env: { ...env, ...parts } });
  closeSync(log);
  server.on('error', () => {});
  server.unref();
  return server;
}

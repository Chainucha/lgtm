import { execFile } from 'node:child_process';
import { basename } from 'node:path';

export type Process = { parent: number; name: string; startedAt: number };
export type Processes = {
  /** Costs nothing, so it can be asked every time. */
  isAlive(pid: number): boolean;
  /** Every process on this computer. This takes about half a second on Windows. */
  list(): Promise<Map<number, Process>>;
};

// One line per process: its number, its parent, when it started in milliseconds, and its name.
const WINDOWS = `Get-CimInstance Win32_Process -Property ProcessId,ParentProcessId,CreationDate,Name | Where-Object CreationDate | ForEach-Object {
  '{0} {1} {2} {3}' -f $_.ProcessId, $_.ParentProcessId, ([DateTimeOffset]$_.CreationDate).ToUnixTimeMilliseconds(), $_.Name }`;

const run = (command: string, args: string[]) =>
  new Promise<string>((resolve, reject) => {
    execFile(command, args, { timeout: 20_000, maxBuffer: 32 * 1024 * 1024, windowsHide: true, env: { ...process.env, LC_ALL: 'C' } }, (error, stdout) => (error ? reject(error) : resolve(stdout)));
  });

/** Reads what the command below prints. "ps" writes the start as "Thu Dec 25 10:05:09 2026", and on a Mac the whole path as the name. */
export function readProcesses(output: string): Map<number, Process> {
  const found = new Map<number, Process>();
  for (const line of output.split(/\r?\n/)) {
    const [, pid, parent, start, name] = /^\s*(\d+)\s+(\d+)\s+(\d{13}|\w+\s+\w+\s+\d+\s+[\d:]+\s+\d{4})\s+(.+?)\s*$/.exec(line) ?? [];
    if (pid) found.set(Number(pid), { parent: Number(parent), startedAt: /^\d+$/.test(start!) ? Number(start) : Date.parse(start!), name: basename(name!) });
  }
  return found;
}

/** The process that listens on a port of this computer, or null when nothing can say it. */
export async function listenerOn(port: number): Promise<number | null> {
  const isWindows = process.platform === 'win32';
  try {
    const output = await (isWindows ? run('netstat', ['-ano', '-p', 'TCP']) : run('lsof', ['-nP', '-t', `-iTCP:${port}`, '-sTCP:LISTEN']));
    // Only the one that listens has no address on the other side. The word for it is in the language of Windows.
    const line = isWindows ? new RegExp(`^\\s*TCP\\s+(?:127\\.0\\.0\\.1|0\\.0\\.0\\.0):${port}\\s+0\\.0\\.0\\.0:0\\s.*?(\\d+)\\s*$`, 'm') : /^(\d+)/;
    return Number(line.exec(output)?.[1]) || null;
  } catch {
    return null;
  }
}

export const processes: Processes = {
  isAlive(pid) {
    try {
      return process.kill(pid, 0);
    } catch (error) {
      return (error as NodeJS.ErrnoException).code === 'EPERM';
    }
  },
  list: async () =>
    readProcesses(await (process.platform === 'win32' ? run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS]) : run('ps', ['-axo', 'pid=,ppid=,lstart=,comm=']))),
};

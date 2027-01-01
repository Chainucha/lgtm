import { execFile, spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { promisify } from 'node:util';
import { agentEnvironment } from '../host/agents.ts';

/** Reads what to start as JSON, so no sign in a path can mean something to PowerShell. */
const WINDOWS = `
$ErrorActionPreference = 'Stop'
$ask = [Console]::In.ReadToEnd() | ConvertFrom-Json
$how = ([wmiclass]'Win32_ProcessStartup').CreateInstance()
$how.ShowWindow = 0
$made = ([wmiclass]'Win32_Process').Create($ask.command, $ask.folder, $how)
if ($made.ReturnValue) { throw ('Windows refused it with code {0}' -f $made.ReturnValue) }
$made.ProcessId`;

/** One argument, as a Windows program reads it. No shell is in between, so only quotes and the backslashes before them count. */
export const quoted = (text: string) => `"${text.replace(/(\\*)"/g, '$1$1\\"').replace(/\\+$/, '$&$&')}"`;

async function askWindows(command: string[]): Promise<number> {
  const ask = JSON.stringify({ command: command.map(quoted).join(' '), folder: homedir() });
  const running = promisify(execFile)('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS], { timeout: 30_000, windowsHide: true });
  // PowerShell reads its input in the code page of the computer.
  running.child.stdin!.end(ask.replace(/[^ -~]/g, (sign) => `\\u${sign.charCodeAt(0).toString(16).padStart(4, '0')}`));
  try {
    return Number((await running).stdout);
  } catch (error) {
    // The message of Node repeats the whole script. The first line of PowerShell says what went wrong.
    const [reason] = (error as { stderr?: string }).stderr?.trim().split(/\r?\n/) ?? [];
    throw new Error(reason || 'PowerShell gave no answer', { cause: error });
  }
}

/**
 * Starts a program without a window that goes on when the terminal closes, and gives back its process.
 * Orca ends all that its terminals started, and a detached child is still one of those. So on Windows a service of Windows starts it.
 * It gets the variables of a new sign-in then, and none of this terminal. What it needs of them must stand in the command.
 */
export async function startOutside(command: string[]): Promise<number> {
  if (process.platform === 'win32') return askWindows(command);
  const [file, ...args] = command as [string, ...string[]];
  const child = spawn(file, args, { detached: true, stdio: 'ignore', cwd: homedir(), env: agentEnvironment() });
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('spawn', () => {
      child.unref();
      resolve(child.pid!);
    });
  });
}

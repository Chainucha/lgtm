import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterEach, expect, test, vi } from 'vitest';
import { quoted, startOutside } from './outside.ts';

const started: number[] = [];
const isAlive = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};
afterEach(() => {
  vi.unstubAllEnvs();
  for (const pid of started.splice(0)) if (isAlive(pid)) process.kill(pid);
});

/** A harmless program: it writes down what it got, and then waits. */
const PROBE = `
import { renameSync, writeFileSync } from 'node:fs';
const [out, ...args] = process.argv.slice(2);
writeFileSync(out + '.new', JSON.stringify({ pid: process.pid, args, names: Object.keys(process.env), path: process.env.PATH }));
renameSync(out + '.new', out);
setTimeout(() => {}, 60_000);`;

function probe(name = 'lgtm-outside-') {
  const folder = mkdtempSync(join(tmpdir(), 'lgtm-outside-'));
  const own = join(folder, name);
  mkdirSync(own);
  writeFileSync(join(own, 'probe.mjs'), PROBE);
  const out = join(own, 'out.json');
  return { folder, out, command: [process.execPath, join(own, 'probe.mjs'), out] };
}
async function answerOf(out: string): Promise<{ pid: number; args: string[]; names: string[]; path: string }> {
  await expect.poll(() => existsSync(out), { timeout: 20_000 }).toBe(true);
  const answer = JSON.parse(readFileSync(out, 'utf8'));
  started.push(answer.pid);
  return answer;
}

test('starts a program from a folder with any name, with its arguments as they are', async () => {
  const { out, command } = probe("one & two 100% %TEMP% 'x' ไทย");
  const args = ['a b', '', "&%TEMP%'^!", 'C:\\ends with\\', 'ไทย'];
  const pid = await startOutside([...command, ...args]);
  const answer = await answerOf(out);
  expect(answer.pid).toBe(pid);
  expect(answer.args).toEqual(args);
});

test('a quote in an argument stays in it', () => {
  expect([quoted('a"b'), quoted('a\\"b'), quoted('a\\b')]).toEqual(['"a\\"b"', '"a\\\\\\"b"', '"a\\b"']);
});

test('nothing of the chat or the terminal comes along', async () => {
  const names = ['CLAUDE_PID', 'CLAUDECODE', 'CLAUDE_CODE_SESSION_ID', 'ORCA_TERMINAL_HANDLE'];
  for (const name of names) vi.stubEnv(name, '1');
  const { out, command } = probe();
  await startOutside(command);
  const answer = await answerOf(out);
  expect(answer.names.filter((name) => names.includes(name))).toEqual([]);
  expect(answer.path).toBeTruthy();
});

test('a program that is not there is an error', async () => {
  await expect(startOutside([join(tmpdir(), 'no such program.exe')])).rejects.toThrow(process.platform === 'win32' ? /^Windows refused it with code 9$/ : 'ENOENT');
});

/** As a terminal of Orca: Windows ends everything in this job as soon as the program that made it ends. */
const IN_A_JOB = `
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices; using System.Diagnostics;
public static class Job {
  [DllImport("kernel32.dll")] static extern IntPtr CreateJobObject(IntPtr a, string name);
  [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int kind, byte[] info, int size);
  [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
  public static bool Enter() {
    var info = new byte[IntPtr.Size == 8 ? 144 : 112];
    BitConverter.GetBytes(0x2000).CopyTo(info, 16);
    var job = CreateJobObject(IntPtr.Zero, null);
    return SetInformationJobObject(job, 9, info, info.Length) && AssignProcessToJobObject(job, Process.GetCurrentProcess().Handle);
  }
}
'@
if (-not [Job]::Enter()) { throw 'no job' }
& $env:TRY_NODE $env:TRY_FILE
if ($env:TRY_WAITS) { Start-Sleep 60 }`;

/** Starts one program beside the terminal and one as a usual detached child, which shows that the job and the kill do what they should. */
const STARTER = (module: string, outside: string[], child: string[]) => `
import { spawn } from 'node:child_process';
const { startOutside } = await import(${JSON.stringify(pathToFileURL(module).href)});
const [file, ...args] = ${JSON.stringify(child)};
spawn(file, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref();
await startOutside(${JSON.stringify(outside)});
if (process.env.TRY_WAITS) setTimeout(() => {}, 60_000);`;

const VISIBLE = `
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class Look {
  [DllImport("kernel32.dll")] public static extern bool FreeConsole();
  [DllImport("kernel32.dll")] public static extern bool AttachConsole(int pid);
  [DllImport("kernel32.dll")] public static extern IntPtr GetConsoleWindow();
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
  public static bool At(int pid) { FreeConsole(); if (!AttachConsole(pid)) throw new Exception("no console"); return IsWindowVisible(GetConsoleWindow()); }
}
'@
[IO.File]::WriteAllText($env:TRY_OUT, [Look]::At($env:TRY_PID))`;

const powershell = ['-NoProfile', '-NonInteractive', '-Command'];

test.runIf(process.platform === 'win32').each(['its job ends', 'its whole tree is killed'])('a program goes on when the terminal closes and %s', async (how) => {
  const [outside, child] = [probe(), probe()];
  const starter = join(outside.folder, 'starter.mjs');
  writeFileSync(starter, STARTER(join(import.meta.dirname, 'outside.ts'), outside.command, child.command));
  const isKill = how.includes('tree');
  const terminal = spawn('powershell.exe', [...powershell, IN_A_JOB], { env: { ...process.env, TRY_NODE: process.execPath, TRY_FILE: starter, TRY_WAITS: isKill ? '1' : '' }, windowsHide: true, stdio: 'ignore' });
  const ended = new Promise((resolve) => terminal.once('exit', resolve));
  const [stays, goes] = await Promise.all([answerOf(outside.out), answerOf(child.out)]);
  if (isKill) execFileSync('taskkill', ['/pid', String(terminal.pid), '/t', '/f'], { stdio: 'ignore', windowsHide: true });
  await ended;
  await expect.poll(() => isAlive(goes.pid), { timeout: 10_000 }).toBe(false);
  expect(isAlive(stays.pid)).toBe(true);
  const seen = join(outside.folder, 'seen.txt');
  spawnSync('powershell.exe', [...powershell, VISIBLE], { env: { ...process.env, TRY_PID: String(stays.pid), TRY_OUT: seen }, windowsHide: true });
  expect(readFileSync(seen, 'utf8')).toBe('False');
}, 60_000);

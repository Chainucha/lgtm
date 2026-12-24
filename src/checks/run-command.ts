import { type ChildProcess, execFile, spawn } from 'node:child_process';

/** On Windows, closing the shell leaves the programs it started running, so the whole tree is closed. */
export function closeTree(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.pid === undefined) return Promise.resolve();
  if (process.platform !== 'win32') {
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch {}
    return Promise.resolve();
  }
  return new Promise((resolve) => execFile('taskkill', ['/PID', String(child.pid), '/T', '/F'], { windowsHide: true }, () => resolve()));
}

export function startCommand(command: string, folder: string, env: Record<string, string> = {}): ChildProcess {
  return spawn(command, {
    cwd: folder,
    shell: true,
    windowsHide: true,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CI: 'true', NO_COLOR: '1', FORCE_COLOR: '0', ...env },
  });
}

type Finished = { ok: boolean; output: string; seconds: number };

export async function runCommand(command: string, folder: string, { minutes, signal }: { minutes: number; signal: AbortSignal }): Promise<Finished> {
  signal.throwIfAborted();
  const started = performance.now();
  const child = startCommand(command, folder);
  const pieces: Buffer[] = [];
  child.stdout!.on('data', (piece) => pieces.push(piece));
  child.stderr!.on('data', (piece) => pieces.push(piece));

  let late = false;
  const stop = () => void closeTree(child);
  const timer = setTimeout(() => {
    late = true;
    stop();
  }, minutes * 60_000);
  signal.addEventListener('abort', stop, { once: true });
  try {
    const code = await new Promise<number | null>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    signal.throwIfAborted();
    const output = Buffer.concat(pieces).toString('utf8') + (late ? `\nStopped by lgtm after ${minutes} minutes` : '');
    return { ok: code === 0 && !late, output, seconds: (performance.now() - started) / 1000 };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}

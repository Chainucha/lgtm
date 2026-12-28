import { spawn } from 'node:child_process';
import { closeSync, openSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

/** Starts a demo that goes on after this command, or stops one: `node scripts/demo/demo.ts start|stop 4543`. */
const LIVE_PORT = 4517;
/** It builds the page first, which takes long on a busy computer. */
const START_MS = 180_000;
const STOP_MS = 15_000;

export function demoPort(text: unknown): number {
  const port = Number(text);
  if (!Number.isInteger(port) || port < 1024) throw new Error('Say the port of a demo, for example 4543');
  if (port === LIVE_PORT) throw new Error(`Port ${LIVE_PORT} belongs to your real lgtm.`);
  return port;
}

export const demoFolder = (port: number) => join(tmpdir(), `lgtm-demo-${port}`);
export const demoToken = (port: number) => readFileSync(join(demoFolder(port), 'home', 'token'), 'utf8').trim();

/** Windows holds the files for a moment after the program has ended. */
function clear(port: number): void {
  for (const left of [demoFolder(port), `${demoFolder(port)}.log`]) rmSync(left, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
}

const answers = (port: number) => fetch(`http://127.0.0.1:${port}/`).then(() => true, () => false);

/** Gives the address to open. The demo ends with this program, unless it `stays`. */
export async function startDemo(port: number, { stays = false } = {}): Promise<string> {
  demoPort(port);
  if (await answers(port)) throw new Error(`Port ${port} is in use. Stop what runs there, or choose another port`);
  const log = `${demoFolder(port)}.log`;
  const file = openSync(log, 'w');
  const args = [join(import.meta.dirname, 'serve.ts'), String(port)];
  const windows = process.platform === 'win32';
  // On Windows a program ends with the one that started it, but not what a shell started. With detached, every Git of the demo would open a window there.
  const demo = stays && windows
    ? spawn(`"${process.execPath}" "${args[0]}" ${port}`, { shell: true, windowsHide: true, stdio: ['ignore', file, file] })
    : spawn(process.execPath, args, { detached: stays, windowsHide: true, stdio: ['ignore', file, file] });
  closeSync(file);
  let ended = false;
  demo.on('exit', () => (ended = true));
  demo.on('error', () => (ended = true));
  demo.unref();
  for (const until = Date.now() + START_MS; Date.now() < until; await sleep(200)) {
    const said = readFileSync(log, 'utf8');
    const address = /^Open (http\S+)/m.exec(said)?.[1];
    if (address && (await answers(port))) return address;
    if (ended) {
      clear(port);
      throw new Error(`The demo did not start:\n${said.trim()}`);
    }
  }
  demo.kill();
  throw new Error(`The demo did not start in ${START_MS / 1000} s. See ${log}`);
}

/** Asks with the token of that demo, so it can never stop another lgtm. */
export async function stopDemo(port: number): Promise<void> {
  demoPort(port);
  if (!(await answers(port))) throw new Error(`No demo runs on port ${port}`);
  const asked = await fetch(`http://127.0.0.1:${port}/api/command`, {
    method: 'POST',
    headers: { authorization: `Bearer ${demoToken(port)}`, 'content-type': 'application/json' },
    body: JSON.stringify({ args: ['stop'], cwd: process.cwd(), terminal: null }),
  });
  if (!asked.ok) throw new Error(`The demo on port ${port} did not take the command to stop: ${await asked.text()}`);
  for (const until = Date.now() + STOP_MS; await answers(port); await sleep(100)) {
    if (Date.now() > until) throw new Error(`The demo on port ${port} still runs`);
  }
  clear(port);
}

if (import.meta.main) {
  const [what, port] = process.argv.slice(2);
  try {
    if (what === 'start') console.log(`Open ${await startDemo(demoPort(port), { stays: true })}`);
    else if (what === 'stop') {
      await stopDemo(demoPort(port));
      console.log(`The demo on port ${port} has stopped.`);
    } else throw new Error('Say start or stop, and a port: node scripts/demo/demo.ts start 4543');
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}

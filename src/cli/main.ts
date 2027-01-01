#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOME, PORT } from '../config.ts';
import { thisChat, thisTerminal } from '../host/this-terminal.ts';

const NOT_RUNNING = 'lgtm is not running. Start it with "lgtm restart".';
const STOP_MS = 10_000;

async function run(args: string[]): Promise<{ ok: boolean; text: string }> {
  try {
    const token = readFileSync(join(HOME, 'token'), 'utf8').trim();
    const res = await fetch(`http://127.0.0.1:${PORT}/api/command`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ args, cwd: process.cwd(), terminal: thisTerminal(), claude: thisChat() }),
      // The others can wait for work, or for a message.
      ...(args[0] === 'stop' && { signal: AbortSignal.timeout(STOP_MS) }),
    });
    return { ok: res.ok, text: await res.text() };
  } catch (error) {
    const { code, cause } = error as NodeJS.ErrnoException & { cause?: NodeJS.ErrnoException };
    if (code === 'ENOENT' || cause?.code === 'ECONNREFUSED') return { ok: false, text: NOT_RUNNING };
    if (cause?.code === 'ECONNRESET' || cause?.code === 'UND_ERR_SOCKET') return { ok: false, text: 'lgtm starts or stops right now. Try again in a moment.' };
    if ((error as Error).name === 'TimeoutError') return { ok: false, text: `lgtm did not answer. ${await (await import('./held-port.ts')).portTrouble('silent')}` };
    throw error;
  }
}

async function answer(args: string[]): Promise<{ ok: boolean; text: string }> {
  if (args[0] === 'restart') return (await import('./restart.ts')).restart(() => run(['stop']));
  if (args[0] === 'open') return (await import('./restart.ts')).open();
  return run(args);
}

if (process.argv[2] === 'serve') await (await import('./serve.ts')).serve();
else {
  const { ok, text } = await answer(process.argv.slice(2));
  if (ok) console.log(text);
  else {
    console.error(text);
    process.exitCode = 1;
  }
}

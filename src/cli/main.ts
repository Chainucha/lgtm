#!/usr/bin/env node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOME, PORT } from '../config.ts';
import { thisChat, thisTerminal } from '../host/this-terminal.ts';

const NOT_RUNNING = 'lgtm is not running. Start it with "lgtm restart".';

async function run(args: string[]): Promise<{ ok: boolean; text: string }> {
  try {
    const token = readFileSync(join(HOME, 'token'), 'utf8').trim();
    const res = await fetch(`http://127.0.0.1:${PORT}/api/command`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ args, cwd: process.cwd(), terminal: thisTerminal(), claude: thisChat() }),
    });
    return { ok: res.ok, text: await res.text() };
  } catch (error) {
    const { code, cause } = error as NodeJS.ErrnoException & { cause?: NodeJS.ErrnoException };
    if (code === 'ENOENT' || cause?.code === 'ECONNREFUSED') return { ok: false, text: NOT_RUNNING };
    throw error;
  }
}

if (process.argv[2] === 'serve') await (await import('./serve.ts')).serve();
else if (process.argv[2] === 'listen') await (await import('./listen.ts')).listen();
else {
  const { ok, text } = process.argv[2] === 'restart' ? await (await import('./restart.ts')).restart(() => run(['stop'])) : await run(process.argv.slice(2));
  if (ok) console.log(text);
  else {
    console.error(text);
    process.exitCode = 1;
  }
}

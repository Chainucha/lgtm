import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer, type Server } from 'node:http';
import { join } from 'node:path';
import { lgtmAt, STARTS_HEADER } from '../address.ts';
import { PORT } from '../config.ts';
import { fillEnvironment } from './environment.ts';

const RUNS = 'lgtm is already running.';

/** Null when something has the port already. */
async function holdPort(): Promise<Server | null> {
  const server = createServer((_, res) => res.writeHead(503, { [STARTS_HEADER]: '1' }).end('lgtm starts now. Try again in a moment.'));
  try {
    await once(server.listen(PORT, '127.0.0.1'), 'listening');
    return server;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EADDRINUSE') return null;
    throw error;
  }
}

/** Without waiting in between, because the held port must go on answering. */
async function buildPage(root: string): Promise<void> {
  const build = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'error'], { stdio: 'inherit', windowsHide: true });
  const [code] = await once(build, 'exit');
  if (code) throw new Error('The page of lgtm could not be built');
}

/** The same as `npm start`, for a program that starts lgtm: it opens no page. */
export async function serve(): Promise<void> {
  const root = join(import.meta.dirname, '../..');
  process.chdir(root);
  if (await lgtmAt()) return console.log(RUNS);
  if (process.platform === 'win32') fillEnvironment();
  // The sign-in, Orca and a terminal can start lgtm at the same moment. The port decides before the page is built, because two builds delete each other's files.
  const held = await holdPort();
  if (!held && (await lgtmAt())) return console.log(RUNS);
  if (held) {
    // A page in another folder is built already.
    if (!process.env.LGTM_WEB) await buildPage(root);
    held.closeAllConnections();
    await new Promise((closed) => held.close(closed));
  }
  // Without the port it says which other program has it.
  await import('../server/main.ts');
}

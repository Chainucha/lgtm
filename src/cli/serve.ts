import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { lgtmAt } from '../address.ts';
import { fillEnvironment } from './environment.ts';
import { holdPort } from './held-port.ts';

const RUNS = 'lgtm is already running.';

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
  const isOurs = await holdPort();
  if (!isOurs && (await lgtmAt())) return console.log(RUNS);
  // A page in another folder is built already.
  if (isOurs && !process.env.LGTM_WEB) await buildPage(root);
  // Without the port it says which other program has it.
  await import('../server/main.ts');
}

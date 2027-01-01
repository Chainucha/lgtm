import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { type At, becomes } from '../address.ts';
import { HOME, PORT } from '../config.ts';
import { notOpened, openPage } from './browser.ts';
import { fillEnvironment } from './environment.ts';
import { holdPort } from './held-port.ts';

/** Only `npm start` has it. */
const opens = process.argv.includes('--open');

/** Without waiting in between, because the held port must go on answering. */
async function buildPage(root: string): Promise<void> {
  const build = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'error'], { stdio: 'inherit', windowsHide: true });
  const [code] = await once(build, 'exit');
  if (code) throw new Error('The page of lgtm could not be built');
}

/** For `npm start`, and for a program that starts lgtm. */
export async function serve(): Promise<void> {
  const root = join(import.meta.dirname, '../..');
  process.chdir(root);
  // A terminal has its variables, and one that is missing there can be missing on purpose.
  if (process.platform === 'win32' && !opens) fillEnvironment();
  // The sign-in, Orca and a terminal can start lgtm at the same moment. The port decides before the page is built, because two builds delete each other's files.
  while (!(await holdPort())) {
    const at = await whoHasPort();
    // Otherwise the one that had it just ended.
    if (at !== 'off') return giveWay(at);
  }
  // A page in another folder is built already.
  if (!process.env.LGTM_WEB) await buildPage(root);
  await import('../server/main.ts');
}

/** An lgtm that loads its server answers nobody. That takes less than a second, and longer right after a sign-in. */
export const whoHasPort = () => becomes(['live', 'starting', 'other', 'off'], 10_000);

/** What a start does when something else has the port. */
export async function giveWay(at: At): Promise<void> {
  if (at === 'live' || at === 'starting') {
    console.log('lgtm is already running.');
    return showPage();
  }
  console.error(`Port ${PORT} is used by another program. Close it and start lgtm again.`);
  process.exitCode = 1;
}

/** Opens the page for `npm start`. */
export async function showPage(): Promise<void> {
  if (!opens) return;
  const place = { home: HOME, port: PORT };
  // Another start can have the port and still build its page.
  await becomes(['live']);
  if (!(await openPage(place))) console.error(notOpened(place));
}

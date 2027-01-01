import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { type At, becomes } from '../address.ts';
import { HOME, PORT } from '../config.ts';
import { RUNS } from '../start-server.ts';
import { notOpened, openPage } from './browser.ts';
import { fillEnvironment } from './environment.ts';
import { holdPort, portTrouble } from './held-port.ts';

/** It takes seconds, and longer on a busy computer. A build that hangs must not keep the port for ever. */
const BUILD_MS = 5 * 60_000;
/** How often a start asks for a port that looks free and can't be had. */
const TRIES = 10;
/** Only `npm start` has it. */
const opens = process.argv.includes('--open');

/** Gives back why it failed, or null. */
export async function buildPage(root: string, within = BUILD_MS): Promise<string | null> {
  const build = spawn(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'error'], { stdio: 'inherit', windowsHide: true, timeout: within, killSignal: 'SIGKILL' });
  const [code, signal] = await once(build, 'exit');
  if (code === 0) return null;
  return signal ? `The build of its page was ended, as lgtm does after ${BUILD_MS / 60_000} minutes.` : 'Its page could not be built.';
}

/** For `npm start`, and for a program that starts lgtm. */
export async function serve(): Promise<void> {
  const root = join(import.meta.dirname, '../..');
  process.chdir(root);
  // The sign-in, Orca and a terminal can start lgtm at the same moment. The port decides first, because two builds delete each other's files. From then on nothing may block, so that it goes on answering.
  for (let tries = 1; !(await holdPort()); tries++) {
    const at = await whoHasPort();
    // With "off", the one that had it just ended. Or it keeps the port and listens to nobody.
    if (at !== 'off' || tries === TRIES) return giveWay(at);
    await sleep(200);
  }
  // A terminal has its variables, and one that is missing there can be missing on purpose.
  if (process.platform === 'win32' && !opens) await fillEnvironment();
  // A page in another folder is built already.
  if (!process.env.LGTM_WEB) {
    console.log('lgtm builds its page first.');
    const trouble = await buildPage(root);
    if (trouble) {
      console.error(`lgtm did not start. ${trouble}`);
      // At once, because the held port would keep this going.
      process.exit(1);
    }
  }
  await import('../server/main.ts');
}

/** An lgtm that loads its server answers nobody. That takes less than a second, and longer right after a sign-in. */
export const whoHasPort = () => becomes(['live', 'starting', 'other', 'off'], 10_000);

/** What a start does when something else has the port. */
export async function giveWay(at: At): Promise<void> {
  if (at === 'live' || at === 'starting') {
    console.log(RUNS);
    return showPage();
  }
  console.error(await portTrouble(at));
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

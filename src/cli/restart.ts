import { setTimeout as sleep } from 'node:timers/promises';
import { lgtmIsRunning } from '../address.ts';
import { HOME } from '../config.ts';
import { askToStart, takeAsk } from '../start-server.ts';

const STOP_MS = 10_000;
/** The plugin looks every 2 seconds. */
const HEARD_MS = 10_000;
// lgtm builds its page first, which takes long on a busy computer.
const START_MS = 60_000;

async function becomes(live: boolean, within: number): Promise<boolean> {
  for (const end = Date.now() + within; Date.now() < end; await sleep(250)) if ((await lgtmIsRunning()) === live) return true;
  return false;
}

/** The plugin starts lgtm, also when it was off. `stop` asks the running one to end. */
export async function restart(stop: () => Promise<unknown>): Promise<{ ok: boolean; text: string }> {
  if (await lgtmIsRunning()) {
    await stop();
    if (!(await becomes(false, STOP_MS))) return { ok: false, text: 'lgtm did not stop, so it was not started again.' };
  }
  askToStart(HOME);
  await sleep(HEARD_MS / 2);
  if (!(await lgtmIsRunning())) await sleep(HEARD_MS / 2);
  if (takeAsk(HOME)) return { ok: false, text: 'lgtm is off. Its plugin in Orca did not answer. Turn the plugin on, or run "npm start" in the lgtm folder.' };
  return (await becomes(true, START_MS)) ? { ok: true, text: 'lgtm is live.' } : { ok: false, text: `lgtm did not start. See server.log in ${HOME}` };
}

import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { becomes, lgtmAt, lgtmIsRunning, START_MS } from '../address.ts';
import { HOME, PORT } from '../config.ts';
import { processes } from '../host/processes.ts';
import { notOpened, openPage } from './browser.ts';
import { startOutside } from './outside.ts';

const STOP_MS = 10_000;
const LGTM = join(import.meta.dirname, '../..');

type Said = { ok: boolean; text: string };
type Launch = (command: string[]) => Promise<number>;

/** What starts lgtm without a window. The variables of lgtm itself stand in it, so it can't land at another home or port. */
export function hiddenStart(env: NodeJS.ProcessEnv): string[] {
  const own = Object.entries(env).filter(([name, value]) => name.startsWith('LGTM_') && value);
  return [process.execPath, join(import.meta.dirname, 'start-hidden.ts'), ...own.map(([name, value]) => `${name}=${name === 'LGTM_HOME' ? resolve(value!) : value}`)];
}

async function start(launch: Launch, port: number): Promise<Said> {
  let starter: number;
  try {
    starter = await launch(hiddenStart(process.env));
  } catch (error) {
    return { ok: false, text: `lgtm did not start. ${(error as Error).message}. Run "npm start" in ${LGTM} instead, and keep that terminal open.` };
  }
  for (const end = Date.now() + START_MS; Date.now() < end; await sleep(100)) {
    // Looked at first, because lgtm can become live between the two.
    const isStarting = processes.isAlive(starter);
    const at = await lgtmAt(port);
    if (at === 'live') return { ok: true, text: 'lgtm is live.' };
    if (!at && !isStarting) return { ok: false, text: `lgtm did not start. See server.log in ${HOME}` };
  }
  return { ok: false, text: `lgtm did not start within a minute. See server.log in ${HOME}` };
}

/** `stop` asks the running one to end. */
export async function restart(stop: () => Promise<unknown>, { launch = startOutside, port = PORT, patience = STOP_MS }: { launch?: Launch; port?: number; patience?: number } = {}): Promise<Said> {
  if (await lgtmIsRunning(port)) {
    await stop();
    if (!(await becomes(false, patience, port))) return { ok: false, text: 'lgtm did not stop, so it was not started again.' };
  }
  return start(launch, port);
}

/** Opens the page, and starts lgtm first when it is off. */
export async function open({ launch = startOutside, home = HOME, port = PORT }: { launch?: Launch; home?: string; port?: number } = {}): Promise<Said> {
  if (!(await lgtmIsRunning(port))) {
    const started = await start(launch, port);
    if (!started.ok) return started;
  }
  const place = { home, port };
  return (await openPage(place)) ? { ok: true, text: 'lgtm is open in your browser.' } : { ok: false, text: notOpened(place) };
}

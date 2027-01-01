import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { becomes, lgtmAt, lgtmIsRunning, START_MS } from '../address.ts';
import { HOME, PORT } from '../config.ts';
import { processes } from '../host/processes.ts';
import { endOfLog } from '../start-server.ts';
import { notOpened, openPage } from './browser.ts';
import { portTrouble } from './held-port.ts';
import { startOutside } from './outside.ts';

const STOP_MS = 10_000;
const MISSES = 5;
const LGTM = join(import.meta.dirname, '../..');

type Said = { ok: boolean; text: string };
type Launch = (command: string[]) => Promise<number>;
/** Each part has its default. Only the tests choose others. */
type Options = { launch?: Launch; home?: string; port?: number; patience?: number };

/** What starts lgtm without a window. The variables of lgtm itself stand in it, so it can't land at another home or port. */
export function hiddenStart(env: NodeJS.ProcessEnv): string[] {
  const own = Object.entries(env).filter(([name, value]) => name.startsWith('LGTM_') && value);
  return [process.execPath, join(import.meta.dirname, 'start-hidden.ts'), ...own.map(([name, value]) => `${name}=${name === 'LGTM_HOME' ? resolve(value!) : value}`)];
}

function why(home: string): string {
  const end = endOfLog(home);
  const file = join(home, 'server.log');
  return end ? `The end of ${file}:\n${end}` : `${file} says nothing about it.`;
}

async function start({ launch = startOutside, home = HOME, port = PORT }: Options): Promise<Said> {
  let starter: number;
  try {
    starter = await launch(hiddenStart(process.env));
  } catch (error) {
    return { ok: false, text: `lgtm did not start. ${(error as Error).message}. Run "npm start" in ${LGTM} instead, and keep that terminal open.` };
  }
  let misses = 0;
  for (const end = Date.now() + START_MS; Date.now() < end; await sleep(100)) {
    // Looked at first, because lgtm can become live between the two.
    const isStarting = processes.isAlive(starter);
    const at = await lgtmAt(port);
    if (at === 'live') return { ok: true, text: 'lgtm is live.' };
    misses = at === 'starting' || isStarting ? 0 : misses + 1;
    // Another start can be the one that runs, and for a moment it answers nobody while its server takes the port.
    if (misses === MISSES) return { ok: false, text: `lgtm did not start. ${why(home)}` };
  }
  return { ok: false, text: `lgtm did not start within a minute. ${why(home)}` };
}

/** `stop` asks the running one to end. */
export async function restart(stop: () => Promise<unknown>, options: Options = {}): Promise<Said> {
  const { port = PORT, patience = STOP_MS } = options;
  let before = await lgtmAt(port);
  // It can be one that still loads and hears no question yet, so it gets time to answer first.
  if (before === 'silent') before = await becomes(['live', 'starting', 'other', 'off'], patience, port);
  // A busy one answers late or not at all, and it is still the old one.
  if (before === 'live' || before === 'silent') {
    const [at] = await Promise.all([becomes(['off', 'other', 'starting'], patience, port), stop().catch(() => {})]);
    const text = 'lgtm did not stop, so it was not started again.';
    if (at === 'live') return { ok: false, text };
    if (at === 'silent') return { ok: false, text: `${text} ${await portTrouble(at, port)}` };
  }
  return start(options);
}

/** Opens the page, and starts lgtm first when it is off. */
export async function open(options: Options = {}): Promise<Said> {
  const { home = HOME, port = PORT } = options;
  if (!(await lgtmIsRunning(port))) {
    const started = await start(options);
    if (!started.ok) return started;
  }
  const place = { home, port };
  return (await openPage(place)) ? { ok: true, text: 'lgtm is open in your browser.' } : { ok: false, text: notOpened(place) };
}

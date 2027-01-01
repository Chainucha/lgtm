import { setTimeout as sleep } from 'node:timers/promises';
import { PORT } from './config.ts';

// Browsers share cookies between every port of one host name. The page has its own
// name so that the dev servers on localhost never receive the lgtm cookie.
export const pageHost = (port: number) => `lgtm.localhost:${port}`;
export const cliHost = (port: number) => `127.0.0.1:${port}`;

export const APP_HEADER = 'x-lgtm';
/** From an lgtm that has the port and still builds its page. */
export const STARTS_HEADER = 'x-lgtm-starts';

/** The page signs in with the token once, and then takes it out of the address. */
export const pageUrl = (token: string, port = PORT) => `http://${pageHost(port)}/?token=${token}`;

/** Null also when another program is on the port, because that one sends no header of lgtm. */
export async function lgtmAt(port = PORT): Promise<'live' | 'starting' | null> {
  try {
    const { headers } = await fetch(`http://${cliHost(port)}/`, { signal: AbortSignal.timeout(2_000) });
    return headers.has(APP_HEADER) ? 'live' : headers.has(STARTS_HEADER) ? 'starting' : null;
  } catch {
    return null;
  }
}
export const lgtmIsRunning = async (port = PORT) => (await lgtmAt(port)) === 'live';

/** How long lgtm may need to start. It builds its page first, which takes long on a busy computer. */
export const START_MS = 60_000;

/** Waits until lgtm runs, or until it is off. Says whether that came in time. */
export async function becomes(live: boolean, within = START_MS, port = PORT): Promise<boolean> {
  for (const end = Date.now() + within; Date.now() < end; await sleep(100)) if ((await lgtmIsRunning(port)) === live) return true;
  return false;
}

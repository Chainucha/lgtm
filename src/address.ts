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

/** `silent` took the question and gave no answer: an lgtm that is busy or loads its server, or a program that hangs. `other` is not lgtm. Only with `off` the port is free. */
export type At = 'live' | 'starting' | 'silent' | 'other' | 'off';

export async function lgtmAt(port = PORT): Promise<At> {
  try {
    const { headers } = await fetch(`http://${cliHost(port)}/`, { signal: AbortSignal.timeout(2_000) });
    return headers.has(APP_HEADER) ? 'live' : headers.has(STARTS_HEADER) ? 'starting' : 'other';
  } catch (error) {
    return (error as { cause?: NodeJS.ErrnoException }).cause?.code === 'ECONNREFUSED' ? 'off' : 'silent';
  }
}
export const lgtmIsRunning = async (port = PORT) => (await lgtmAt(port)) === 'live';
/** Also while it still starts. */
export const lgtmHasPort = async (port = PORT) => ['live', 'starting'].includes(await lgtmAt(port));

/** How long lgtm may need to start. It builds its page first, which takes long on a busy computer. */
export const START_MS = 60_000;

/** Waits for one of these, and gives back what is there at the end. */
export async function becomes(wanted: At[], within = START_MS, port = PORT): Promise<At> {
  for (const end = Date.now() + within; ; await sleep(100)) {
    const at = await lgtmAt(port);
    if (wanted.includes(at) || Date.now() > end) return at;
  }
}

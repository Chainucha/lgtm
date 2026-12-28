import { PORT } from './config.ts';

// Browsers share cookies between every port of one host name. The page has its own
// name so that the dev servers on localhost never receive the lgtm cookie.
export const pageHost = (port: number) => `lgtm.localhost:${port}`;
export const cliHost = (port: number) => `127.0.0.1:${port}`;

export const APP_HEADER = 'x-lgtm';

/** The page signs in with the token once, and then takes it out of the address. */
export const pageUrl = (token: string, port = PORT) => `http://${pageHost(port)}/?token=${token}`;

/** Another program on the same port does not send the header. */
export async function lgtmIsRunning(port = PORT): Promise<boolean> {
  try {
    const res = await fetch(`http://${cliHost(port)}/`, { signal: AbortSignal.timeout(2_000) });
    return res.headers.has(APP_HEADER);
  } catch {
    return false;
  }
}

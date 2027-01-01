import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { lgtmIsRunning, pageHost, pageUrl } from '../address.ts';

// The plugin of Orca uses this too, and it has no packages. So this file and what it imports use only Node.

const run = promisify(execFile);

export type Place = { home: string; port: number };

const tokenFile = (home: string) => join(home, 'token');
export const readToken = (home: string) => readFileSync(tokenFile(home), 'utf8').trim();

/** With LGTM_BROWSER, Node runs that file with the address, so you can try lgtm without a tab on your screen. */
function openInBrowser(url: string): Promise<unknown> {
  if (process.env.LGTM_BROWSER) return run(process.execPath, [process.env.LGTM_BROWSER, url], { windowsHide: true });
  if (process.platform === 'win32') return run('rundll32', ['url.dll,FileProtocolHandler', url]);
  return run(process.platform === 'darwin' ? 'open' : 'xdg-open', [url]);
}

/** Opens the page in the default browser, signed in, and says whether it did. */
export async function openPage({ home, port }: Place, open: (url: string) => Promise<unknown> = openInBrowser): Promise<boolean> {
  if (!(await lgtmIsRunning(port))) return false;
  try {
    await open(pageUrl(readToken(home), port));
    return true;
  } catch {
    // The error holds the address with the token, so it goes nowhere.
    return false;
  }
}

/** The address here has no token, because other programs can read what a terminal shows. */
export const notOpened = ({ home, port }: Place) =>
  `The page did not open in your browser. It is at http://${pageHost(port)}. To sign in there, put /?token= and the text of ${tokenFile(home)} behind that address.`;

import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { lgtmIsRunning, pageUrl } from '../address.ts';
import { HOME, PORT } from '../config.ts';

// Orca installs this folder without packages, so this file and what it imports use only Node.

/** The part of Orca's worker API that lgtm uses. Orca shows the text that a command gives back. */
type Orca = { commands: { register(id: string, run: () => Promise<string>): void } };
type Place = { home: string; port: number; open: (url: string) => Promise<unknown> };

const run = promisify(execFile);

function openInBrowser(url: string): Promise<unknown> {
  if (process.platform === 'win32') return run('rundll32', ['url.dll,FileProtocolHandler', url]);
  return run(process.platform === 'darwin' ? 'open' : 'xdg-open', [url]);
}

export async function openPage({ home, port, open }: Place): Promise<string> {
  if (!(await lgtmIsRunning(port))) return 'lgtm is not running. Start it with "npm start" in the lgtm folder.';
  try {
    await open(pageUrl(readFileSync(join(home, 'token'), 'utf8').trim(), port));
    return 'lgtm is open in your browser.';
  } catch {
    // Not the message of the error, because it holds the address with the token.
    return 'Your browser did not open.';
  }
}

export default function activate(orca: Orca): void {
  orca.commands.register('open-in-browser', () => openPage({ home: HOME, port: PORT, open: openInBrowser }));
}

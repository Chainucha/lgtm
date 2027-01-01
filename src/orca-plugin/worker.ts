import { existsSync } from 'node:fs';
import { lgtmIsRunning } from '../address.ts';
import { openPage } from '../cli/browser.ts';
import { HOME, PORT } from '../config.ts';
import { startServer, takeAsk } from '../start-server.ts';

// Orca installs this folder without packages, so this file and what it imports use only Node.

const ROUND_MS = 5_000;
const ASKED_MS = 2_000;

/** The part of Orca's worker API that lgtm uses. */
type Orca = {
  commands: { register(id: string, run: () => Promise<void>): void };
  host: { call(method: 'statusBar.update', change: { id: string; visible: boolean }): Promise<unknown> };
  log(message: string): void;
};

/** Says whether it started lgtm. Without its folder lgtm was never set up here. */
export async function startLgtm({ home, port, start }: { home: string; port: number; start: (home: string) => void }): Promise<boolean> {
  if (!existsSync(home) || (await lgtmIsRunning(port))) return false;
  start(home);
  return true;
}

/** Calls `show` when lgtm starts or stops, and once at the beginning. Gives back how to stop looking. */
export function watchLgtm(port: number, show: (live: boolean) => Promise<unknown>, every = ROUND_MS): () => void {
  let shown: boolean | undefined;
  let stopped = false;
  let next: NodeJS.Timeout | undefined;
  async function round() {
    const live = await lgtmIsRunning(port);
    if (stopped) return;
    // When Orca refuses, `shown` stays as it was and the next round tries again.
    if (live !== shown) await show(live).then(() => void (shown = live), () => {});
    if (!stopped) next = setTimeout(round, every);
  }
  void round();
  return () => {
    stopped = true;
    clearTimeout(next);
  };
}

let stopWatching = () => {};
let listening: NodeJS.Timeout | undefined;

export default function activate(orca: Orca): void {
  // Orca shows whatever a command gives back, so this one gives back nothing.
  orca.commands.register('open-in-browser', async () => {
    if (!(await openPage({ home: HOME, port: PORT }))) orca.log('The page of lgtm did not open.');
  });
  const start = () => void startLgtm({ home: HOME, port: PORT, start: startServer }).catch((error: Error) => orca.log(`lgtm did not start. ${error.message}`));
  // Once, and then only when `lgtm restart` asks, so that lgtm stays off after you stopped it.
  start();
  listening = setInterval(() => takeAsk(HOME) && start(), ASKED_MS);
  stopWatching = watchLgtm(PORT, (live) => orca.host.call('statusBar.update', { id: 'open', visible: live }));
}

export function deactivate(): void {
  stopWatching();
  clearInterval(listening);
}

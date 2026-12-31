import { execFileSync } from 'node:child_process';
import { orcaHost } from '../src/host/orca.ts';

// Tries every Orca feature lgtm needs with one short chat on the cheapest model, and closes it at the end.
// The folder must be one that Claude trusts.
const [folder = process.cwd()] = process.argv.slice(2);
// lgtm runs without a terminal. In one, Orca fills in what is missing, and this check would hide a fault.
for (const name of Object.keys(process.env)) if (name.startsWith('ORCA_') && name !== 'ORCA_USER_DATA_PATH') delete process.env[name];
const orca = orcaHost();
const MODEL = 'claude-haiku-5-5';
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let failed = false;

async function step<T>(name: string, work: () => Promise<T>): Promise<T> {
  const start = performance.now();
  const time = () => `${((performance.now() - start) / 1000).toFixed(1)} s`;
  try {
    const result = await work();
    console.log(`works   ${name.padEnd(44)} ${time()}`);
    return result;
  } catch (error) {
    console.log(`BROKEN  ${name.padEnd(44)} ${time()}\n        ${(error as Error).message}`);
    failed = true;
    throw error;
  }
}

async function until<T>(what: string, seconds: number, look: () => Promise<T | null | undefined | false>): Promise<T> {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await pause(1000)) {
    const found = await look();
    if (found) return found;
  }
  throw new Error(`${what} within ${seconds} seconds`);
}

/** lgtm never opens a chat of yours itself, so this is not in the host. */
function openChat(claude: string): string {
  const run = (...args: string[]) => JSON.parse(execFileSync(process.platform === 'win32' ? 'orca.exe' : 'orca', [...args, '--json'], { encoding: 'utf8', windowsHide: true })).result;
  const worktree = run('worktree', 'ps').worktrees.filter(({ isArchived, hostId, worktreeId }: Place) => !isArchived && hostId === 'local' && !worktreeId.startsWith('folder:')).sort((a: Place, b: Place) => b.lastActivityAt - a.lastActivityAt)[0].worktreeId;
  const command = process.platform === 'win32' ? `cd /d "${folder}" && ${claude}` : `cd '${folder}' && ${claude}`;
  return run('terminal', 'create', `--worktree=id:${worktree}`, ...(process.platform === 'win32' ? ['--shell=cmd.exe'] : []), '--title=lgtm check', `--command=${command}`).terminal.handle;
}
type Place = { isArchived?: boolean; hostId: string; worktreeId: string; lastActivityAt: number };
const close = (terminal: string) => void execFileSync(process.platform === 'win32' ? 'orca.exe' : 'orca', ['terminal', 'close', `--terminal=${terminal}`, '--tab', '--json'], { windowsHide: true });

const quietly = 'This is a short test. Skip all startup reading. Do not use tools, and do not read or change files. Now say MANGO.';
let terminal: string | undefined;
try {
  const opened = terminal = await step('open a chat in a terminal', async () => openChat(`claude --model ${MODEL} "${quietly}"`));
  await step('see it on the list of chats', () => until('Orca does not list it', 40, async () => (await orca.sessions()).find((one) => one.terminal === opened)));
  await step('see that it finished its turn', () => until('It was not ready', 60, async () => (await orca.sessions()).find((one) => one.terminal === opened && (one.state === 'idle' || one.state === 'finished'))));
  await step('bring it to the front', () => orca.show(opened));
} catch {
  // The step already said what is broken.
}
if (terminal) {
  const last = terminal;
  await step('close it', async () => close(last)).catch(() => {});
}
process.exitCode = failed ? 1 : 0;

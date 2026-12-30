import { execFileSync } from 'node:child_process';
import { claudeRuns } from '../src/host/claude.ts';
import { orcaHost } from '../src/host/orca.ts';

// Tries every Orca feature lgtm needs with one short chat on the cheapest model.
// Then it opens the same chat again in a new terminal, because a message must find it there. At the end it closes both.
// The role needs a shell, because a chat fetches its message with a command. The folder must be one that Claude trusts.
const [folder = process.cwd(), role = 'code-reviewer'] = process.argv.slice(2);
// lgtm runs without a terminal. In one, Orca fills in what is missing, and this check would hide a fault.
for (const name of Object.keys(process.env)) if (name.startsWith('ORCA_') && name !== 'ORCA_USER_DATA_PATH') delete process.env[name];
const orca = orcaHost();
const runs = claudeRuns();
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

/** The Claude process in a terminal, found by its parents. */
async function runIn(terminal: string) {
  const [all, terminals] = await Promise.all([runs.all(), orca.terminals()]);
  const shell = terminals.find((one) => one.terminal === terminal)?.pid;
  return all.find(({ parents }) => shell !== undefined && parents.includes(shell));
}

async function wakeAndRead(terminal: string): Promise<void> {
  const message = await orca.wake(terminal, 'lgtm check', 'Nothing to do.');
  await until('The chat did not read its message', 40, () => orca.isRead(message));
}

/** lgtm never opens a chat of yours itself, so this is not in the host. With `beside` it opens in the workspace of that terminal. */
function openChat(claude: string, beside?: string): string {
  const run = (...args: string[]) => JSON.parse(execFileSync(process.platform === 'win32' ? 'orca.exe' : 'orca', [...args, '--json'], { encoding: 'utf8', windowsHide: true })).result;
  const worktree = beside
    ? run('terminal', 'list').terminals.find(({ handle }: { handle: string }) => handle === beside).worktreeId
    : run('worktree', 'ps').worktrees.filter(({ isArchived, hostId, worktreeId }: Place) => !isArchived && hostId === 'local' && !worktreeId.startsWith('folder:')).sort((a: Place, b: Place) => b.lastActivityAt - a.lastActivityAt)[0].worktreeId;
  const command = process.platform === 'win32' ? `cd /d "${folder}" && ${claude}` : `cd '${folder}' && ${claude}`;
  return run('terminal', 'create', `--worktree=id:${worktree}`, ...(process.platform === 'win32' ? ['--shell=cmd.exe'] : []), '--title=lgtm check', `--command=${command}`).terminal.handle;
}
type Place = { isArchived?: boolean; hostId: string; worktreeId: string; lastActivityAt: number };
const close = (terminal: string) => void execFileSync(process.platform === 'win32' ? 'orca.exe' : 'orca', ['terminal', 'close', `--terminal=${terminal}`, '--tab', '--json'], { windowsHide: true });

const quietly = 'This is a short test. Skip all startup reading. Do not use tools, and do not read or change files. One exception: when a message from Orca tells you to run orca orchestration check, run that and nothing else. Now say MANGO.';
let terminal: string | undefined;
try {
  const first = terminal = await step(`open a chat in a terminal (${role})`, async () => openChat(`claude --agent ${role} --model ${MODEL} "${quietly}"`));
  const { chat } = await step('find the chat in its terminal', () => until('No chat was found', 40, () => runIn(first)));
  await step('see it on the list of chats', () => until('Orca does not list it', 20, async () => (await orca.sessions()).find((one) => one.terminal === first)));
  await step('wait until it can take a message', () => until('It was not ready', 60, async () => (await runIn(first))?.idleSince));
  await step('wake it, and see that it read the message', () => wakeAndRead(first));
  await step('bring it to the front', () => orca.show(first));
  const second = await step('open the same chat in a new terminal', async () => openChat(`claude --resume ${chat} --model ${MODEL}`, first));
  terminal = second;
  await step('close the old one', async () => close(first));
  await step('find the chat again by its id', () => until('The chat was not found', 40, async () => (await runIn(second))?.chat === chat));
  await step('wait until it can take a message', () => until('It was not ready', 40, async () => (await runIn(second))?.idleSince));
  await step('wake it there, and see that it read that', () => wakeAndRead(second));
} catch {
  // The step already said what is broken.
}
if (terminal) {
  const last = terminal;
  await step('close it', async () => close(last)).catch(() => {});
}
process.exitCode = failed ? 1 : 0;

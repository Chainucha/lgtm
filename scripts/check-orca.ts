import { execFileSync } from 'node:child_process';
import { claudeRuns } from '../src/host/claude.ts';
import type { Agent } from '../src/host/host.ts';
import { orcaHost } from '../src/host/orca.ts';

// Tries every Orca feature lgtm needs with one short agent on the cheapest model, then closes it.
// After that it opens the same chat again in a new terminal, because a message must find it there.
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

async function answer(agent: Agent, expected: string): Promise<void> {
  for (let tries = 0; tries < 45; tries++) {
    const state = await orca.look(agent);
    if (state === 'gone') throw new Error('The agent stopped');
    if (state === 'waiting') throw new Error('The agent waits for a person. Look at its terminal in Orca');
    // The file with its words comes a moment after its first word. lgtm looks again in its next round too.
    const reply = state === 'idle' ? await orca.readAnswer(agent).catch(() => null) : null;
    if (reply?.text.includes(expected)) return;
    await pause(1000);
  }
  throw new Error(`The answer did not contain ${expected} within 45 seconds`);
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

async function wakeAndRead(agent: Agent): Promise<void> {
  const message = await orca.wake(agent.terminal, 'lgtm check', 'Nothing to do.');
  await until('The chat did not read its message', 40, () => orca.isRead(message)).catch(async (error: Error) => {
    const said = await orca.readAnswer(agent).catch(() => null);
    throw new Error(`${error.message}. It is ${await orca.look(agent)}, and said last: ${said?.text.slice(-200) ?? 'nothing'}`);
  });
}

/** lgtm never opens a chat again itself, so this is not in the host. */
function openAgain(chat: string): Agent {
  const run = (...args: string[]) => JSON.parse(execFileSync(process.platform === 'win32' ? 'orca.exe' : 'orca', [...args, '--json'], { encoding: 'utf8', windowsHide: true })).result;
  const { worktreeId } = run('terminal', 'list').terminals.find(({ handle }: { handle: string }) => handle === agent!.terminal);
  const command = process.platform === 'win32' ? `cd /d "${folder}" && claude --resume ${chat} --model ${MODEL}` : `cd '${folder}' && claude --resume ${chat} --model ${MODEL}`;
  const { terminal } = run('terminal', 'create', `--worktree=id:${worktreeId}`, ...(process.platform === 'win32' ? ['--shell=cmd.exe'] : []), '--title=lgtm check again', `--command=${command}`);
  return { terminal: terminal.handle, pane: terminal.paneKey };
}

const quietly = 'This is a short test. Skip all startup reading. Do not use tools, and do not read or change files. One exception: when a message from Orca tells you to run "orca orchestration check", run that and nothing else.';
let agent: Agent | undefined;
let again: Agent | undefined;
try {
  agent = await step(`start an agent (${role})`, () => orca.startAgent({ role, folder, title: 'lgtm check', model: MODEL }));
  const running = agent;
  await step('wait until it can take work', async () => {
    for (let tries = 0; tries < 20; tries++) {
      const ready = await orca.isReady(running);
      // In the first second the empty shell counts as ready, before Claude starts in it.
      if (ready === 'ready' && (await orca.look(running)) !== 'gone') return;
      if (ready === 'waiting') throw new Error('Claude asks something first. Look at its terminal in Orca');
      await pause(500);
    }
    throw new Error('The agent did not start');
  });
  await step('see that it is running', async () => {
    if ((await orca.look(running)) === 'gone') throw new Error('Orca does not list the agent');
  });
  await step('give it work', () => orca.giveWork(running, `${quietly}\nWrite the numbers from 1 to 700 separated by spaces, all of them, and then the word MANGO.`));
  await step('read its answer', () => answer(running, 'MANGO'));
  await step('wake it, and see that it read the message', () => wakeAndRead(running));
  const { chat } = await step('find the chat in its terminal', () => until('No chat was found', 10, () => runIn(running.terminal)));
  again = await step('open the same chat in a new terminal', async () => openAgain(chat));
  const { terminal } = again;
  await step('close the old one', () => orca.stopAgent(running));
  await step('find the chat again by its id', () => until('The chat was not found', 40, async () => (await runIn(terminal))?.chat === chat));
  await step('wait until it can take a message', () => until('It was not ready', 40, async () => (await runIn(terminal))?.idleSince));
  await step('wake it there, and see that it read that', () => wakeAndRead(again!));
} catch {
  // The step already said what is broken.
}
if (agent) {
  const running = again ?? agent;
  await step('close it', () => orca.stopAgent(running)).catch(() => {});
  await step('see that it is gone', async () => {
    for (let tries = 0; tries < 10; tries++) {
      if ((await orca.look(running)) === 'gone') return;
      await pause(500);
    }
    throw new Error('Orca still lists the agent');
  }).catch(() => {});
}
process.exitCode = failed ? 1 : 0;

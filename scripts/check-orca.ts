import { homedir } from 'node:os';
import type { Agent } from '../src/host/host.ts';
import { orcaHost } from '../src/host/orca.ts';

// Tries every Orca feature lgtm needs with one short agent on the cheapest model, then closes it.
const [folder = homedir(), role = 'boss'] = process.argv.slice(2);
// lgtm runs without a terminal. In one, Orca fills in what is missing, and this check would hide a fault.
for (const name of Object.keys(process.env)) if (name.startsWith('ORCA_') && name !== 'ORCA_USER_DATA_PATH') delete process.env[name];
const orca = orcaHost();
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
    const reply = state === 'idle' ? await orca.readAnswer(agent) : null;
    if (reply?.text.includes(expected)) return;
    await pause(1000);
  }
  throw new Error(`The answer did not contain ${expected} within 45 seconds`);
}

const quietly = 'This is a short test. Skip all startup reading. Do not use tools, and do not read or change files.';
let agent: Agent | undefined;
try {
  agent = await step(`start an agent (${role})`, () => orca.startAgent({ role, folder, title: 'lgtm check', model: 'claude-haiku-5-5' }));
  const running = agent;
  await step('wait until it can take work', async () => {
    for (let tries = 0; tries < 20; tries++) {
      const ready = await orca.isReady(running);
      if (ready === 'ready') return;
      if (ready === 'waiting') throw new Error('Claude asks something first. Look at its terminal in Orca');
    }
    throw new Error('The agent did not start');
  });
  await step('see that it is running', async () => {
    if ((await orca.look(running)) === 'gone') throw new Error('Orca does not list the agent');
  });
  await step('give it work', () => orca.giveWork(running, `${quietly}\nWrite the numbers from 1 to 700 separated by spaces, all of them, and then the word MANGO.`));
  await step('read its answer', () => answer(running, 'MANGO'));
  await step('wake its terminal', () => orca.wake(running.terminal, 'lgtm check', 'Nothing to do.'));
} catch {
  // The step already said what is broken.
}
if (agent) {
  const running = agent;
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

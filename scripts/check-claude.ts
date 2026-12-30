import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { claudeAgents } from '../src/host/agents.ts';
import { type Agent, type AgentState, NotTrusted } from '../src/host/host.ts';
import { processes } from '../src/host/processes.ts';
import { AGENT_SCHEMA, createAgentStore } from '../src/store/agents.ts';

// Tries everything lgtm needs from Claude's background with one short agent on the cheapest model, then removes it.
// Run it after an update of Claude Code. The folder must be one that Claude trusts outside Orca.
const [folder = process.cwd(), role = 'code-reviewer'] = process.argv.slice(2);
const MODEL = 'claude-haiku-5-5';
// Its own list of agents, so the ones of the lgtm that runs are safe.
const db = new DatabaseSync(':memory:');
db.exec(AGENT_SCHEMA);
const agents = claudeAgents({ started: createAgentStore(db), inUse: () => (agent ? [agent] : []) });
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
let failed = false;
let agent: Agent | undefined;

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

async function until<T>(what: string, seconds: number, look: () => Promise<T | null | false>): Promise<T> {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await pause(500)) {
    const found = await look();
    if (found) return found;
  }
  throw new Error(`${what} within ${seconds} seconds`);
}

const is = (agent: Agent, wanted: AgentState) => async () => {
  const state = await agents.look(agent);
  if (state === 'waiting') throw new Error(`The agent waits for a person. Run "claude attach ${agent.id}"`);
  if (state === 'gone' && wanted !== 'gone') throw new Error('The agent stopped');
  return state === wanted;
};

const answers = (agent: Agent, expected: string, state: AgentState = 'idle') =>
  until(`The answer was not ${expected}`, 60, async () => (await is(agent, state)()) && (await agents.readAnswer(agent))?.includes(expected));

async function refusesNewFolder(): Promise<void> {
  const fresh = mkdtempSync(join(tmpdir(), 'lgtm-check-'));
  try {
    const agent = await agents.startAgent({ role, folder: fresh, title: 'lgtm check', text: 'Say MANGO.', model: MODEL }).catch((error: unknown) => {
      if (error instanceof NotTrusted) return null;
      throw error;
    });
    if (agent) await agents.stopAgent(agent);
    if (agent) throw new Error('Claude trusts every folder here, so lgtm can not tell whether it still knows that answer');
  } finally {
    rmSync(fresh, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  }
}

// Something that goes on for two minutes, and that few others run.
const [program, command] = process.platform === 'win32' ? ['ping.exe', 'ping -n 120 127.0.0.1'] : ['sleep', 'sleep 120'];
const commands = async () => [...(await processes.list())].filter(([, { name }]) => name.toLowerCase() === program).map(([pid]) => pid);
let left: number[] = [];

async function leaveCommand(agent: Agent): Promise<void> {
  const before = await commands();
  await agents.tellAgent(agent, `Use the Bash tool once, with run_in_background, for this command: ${command}\nDon't wait for it and don't stop it. Use no other tool. Then end your turn with the word GUAVA.`);
  left = await until('The command did not start', 60, async () => {
    const now = (await commands()).filter((pid) => !before.includes(pid));
    return now.length > 0 && now;
  });
}

const quietly = 'This is a short test. Skip all startup reading. Do not use tools, and do not read or change files.';
try {
  await step('see that a folder is not trusted', refusesNewFolder);
  agent = await step(`start an agent (${role})`, () =>
    agents.startAgent({ role, folder, title: 'lgtm check', model: MODEL, text: `${quietly}\nWrite the numbers from 1 to 700 separated by spaces, all of them, and then the word MANGO.` }));
  const running = agent;
  await step('see that it works', () => until('It did not begin', 30, is(running, 'working')));
  await step('read its whole answer', () => answers(running, 'MANGO'));
  const model = await step('read which model it is', async () => {
    const ran = await agents.readModel(running);
    if (ran !== MODEL) throw new Error(`It runs on ${ran}, and lgtm asked for ${MODEL}`);
    return ran;
  });
  await step('give it more text', () => agents.tellAgent(running, `${quietly}\nSay the word PAPAYA, and the last word of your answer before.`));
  await step('read its new answer', () => answers(running, 'PAPAYA'));
  await step('see that its model stayed the same', async () => {
    const ran = await agents.readModel(running);
    if (ran !== model) throw new Error(`It went on with ${ran} in place of ${model}`);
  });
  await step('let it leave a command running', () => leaveCommand(running));
  await step('read its answer while the command runs', () => answers(running, 'GUAVA', 'resting'));
} catch {
  // The step already said what is broken.
}
if (agent) {
  const running = agent;
  await step('stop it', () => agents.stopAgent(running)).catch(() => {});
  await step('see that it is gone', () => until('Claude still lists the agent', 10, is(running, 'gone'))).catch(() => {});
  if (left.length) await step('see that its command ended with it', () => until('The command goes on', 10, async () => !(await commands()).some((pid) => left.includes(pid)))).catch(() => {});
}
process.exitCode = failed ? 1 : 0;

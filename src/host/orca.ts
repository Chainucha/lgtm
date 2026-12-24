import { execFile } from 'node:child_process';
import { z } from 'zod';
import { type Agent, type AgentState, type Host, HostError } from './host.ts';

const ORCA = process.platform === 'win32' ? 'orca.exe' : 'orca';
const READY_WAIT_MS = 2_000;
// Windows refuses command lines over 32,767 characters.
const LONGEST_TEXT = 30_000;

/** Runs orca and returns what it printed. Orca prints its reason on stdout, also when it fails. */
export type RunOrca = (args: string[]) => Promise<string>;

const runOrca: RunOrca = (args) =>
  new Promise((resolve, reject) => {
    execFile(ORCA, args, { timeout: 60_000, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (error, stdout) => {
      if (stdout.trim()) resolve(stdout);
      else reject(new HostError(error?.code === 'ENOENT' ? 'The orca command was not found' : 'Orca gave no answer. Check that it is running'));
    });
  });

const envelope = z.union([
  z.object({ ok: z.literal(true), result: z.unknown() }),
  z.object({ ok: z.literal(false), error: z.object({ code: z.string(), message: z.string() }) }),
]);
const anything = z.unknown();
const createdTerminal = z.object({ terminal: z.object({ handle: z.string(), paneKey: z.string() }) });
const waited = z.object({ wait: z.object({ satisfied: z.boolean(), blockedReason: z.string().nullish() }) });
const sent = z.object({ send: z.object({ accepted: z.boolean(), prompt: z.object({ stages: z.array(z.string()) }) }) });
const agentList = z.object({
  agents: z.array(
    z.object({
      paneKey: z.string().nullish(),
      orcaSessionId: z.string().nullable(),
      state: z.enum(['working', 'blocked', 'waiting', 'done']),
    }),
  ),
});
const transcript = z.object({
  entries: z.array(z.object({ kind: z.string(), role: z.string().optional(), text: z.string().optional() })),
});

const STATES = { working: 'working', blocked: 'waiting', waiting: 'waiting', done: 'idle' } as const;

export function orcaHost(run: RunOrca = runOrca): Host {
  async function ask<T>(command: string, args: string[], schema: z.ZodType<T>): Promise<T> {
    const output = await run([...command.split(' '), ...args, '--json']);
    const unknown = () => new HostError(`Orca answered "orca ${command}" in a way lgtm doesn't know. Orca may have changed.`);
    let answer: z.infer<typeof envelope>;
    try {
      answer = envelope.parse(JSON.parse(output));
    } catch {
      throw unknown();
    }
    if (!answer.ok) throw new HostError(`Orca refused "orca ${command}": ${answer.error.message}`);
    const result = schema.safeParse(answer.result);
    if (!result.success) throw unknown();
    return result.data;
  }

  const find = async (agent: Agent) =>
    (await ask('agent list', [], agentList)).agents.find((row) => row.paneKey === agent.pane);

  return {
    async openTab(url) {
      await ask('tab create', [`--url=${url}`, '--focus'], anything);
    },

    async startAgent({ role, folder, title, model }) {
      for (const word of [role, model ?? '']) {
        if (!/^[\w.-]*$/.test(word)) throw new HostError(`"${word}" can't be used in a command`);
      }
      if (/["%\r\n]/.test(folder)) throw new HostError(`The folder name ${folder} can't be used in a command`);

      const claude = `claude --agent ${role}${model ? ` --model ${model}` : ''}`;
      const windows = process.platform === 'win32';
      const command = windows ? `cd /d "${folder}" && ${claude}` : `cd '${folder.replaceAll("'", `'\\''`)}' && ${claude}`;
      const { terminal } = await ask(
        'terminal create',
        [...(windows ? ['--shell=cmd.exe'] : []), `--title=${title}`, `--command=${command}`],
        createdTerminal,
      );
      return { terminal: terminal.handle, pane: terminal.paneKey };
    },

    async isReady(agent) {
      const { wait } = await ask(
        'terminal wait',
        [`--terminal=${agent.terminal}`, '--for=tui-idle', `--timeout-ms=${READY_WAIT_MS}`],
        waited,
      );
      if (wait.satisfied) return 'ready';
      return wait.blockedReason ? 'waiting' : 'starting';
    },

    async giveWork(agent, text) {
      if (text.length > LONGEST_TEXT) throw new HostError(`The work text has ${text.length} characters, the most is ${LONGEST_TEXT}`);
      const { send } = await ask(
        'terminal send',
        [`--terminal=${agent.terminal}`, `--text=${text}`, '--enter', '--wait-submit=15'],
        sent,
      );
      if (!send.prompt.stages.includes('turn_started')) throw new HostError('The agent got its work but did not start on it');
    },

    async look(agent): Promise<AgentState> {
      const row = await find(agent);
      return row ? STATES[row.state] : 'gone';
    },

    async readAnswer(agent) {
      const row = await find(agent);
      if (!row?.orcaSessionId || row.state === 'working') return null;
      const { entries } = await ask('agent read', [`orca_session_id:${row.orcaSessionId}`], transcript);
      const last = entries.filter((entry) => entry.kind === 'message').at(-1);
      return last?.role === 'assistant' ? (last.text ?? null) : null;
    },

    async stopAgent(agent) {
      await ask('terminal close', [`--terminal=${agent.terminal}`, '--tab'], anything);
    },

    async wake(terminal, subject, body) {
      await ask(
        'orchestration send',
        [`--to=${terminal}`, '--type=handoff', `--subject=${subject}`, `--body=${body}`],
        anything,
      );
    },
  };
}

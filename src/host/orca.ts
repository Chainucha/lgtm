import { execFile } from 'node:child_process';
import { z } from 'zod';
import { doingOf } from './doing.ts';
import { type Agent, type AgentState, type Host, HostError, type SessionState, TerminalClosed } from './host.ts';
import { fitsCommand } from './roles.ts';

const ORCA = process.platform === 'win32' ? 'orca.exe' : 'orca';
const READY_WAIT_MS = 2_000;
// Windows refuses command lines over 32,767 characters.
const LONGEST_TEXT = 30_000;
// "agent read" keeps about 1,200 characters of a reply and marks the cut. "agent list" keeps 8,000 and says nothing.
const CUT_MARK = '… (truncated)';
const LONGEST_MESSAGE = 8_000;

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

class Refused extends HostError {
  constructor(command: string, { code, message }: { code: string; message: string }) {
    super(`Orca refused "orca ${command}": ${message}`);
    this.code = code;
  }
  readonly code: string;
}
const createdTerminal = z.object({ terminal: z.object({ handle: z.string(), paneKey: z.string() }) });
const waited = z.object({ wait: z.object({ satisfied: z.boolean(), blockedReason: z.string().nullish() }) });
const sent = z.object({ send: z.object({ accepted: z.boolean(), prompt: z.object({ stages: z.array(z.string()) }) }) });
const agentList = z.object({
  agents: z.array(
    z.object({
      paneKey: z.string().nullish(),
      orcaSessionId: z.string().nullable(),
      state: z.enum(['working', 'blocked', 'waiting', 'done']),
      lastAssistantMessage: z.string().nullish(),
    }),
  ),
});
const transcript = z.object({
  entries: z.array(z.object({ kind: z.string(), role: z.string().optional(), text: z.string().optional() })),
});

const terminalList = z.object({ terminals: z.array(z.object({ handle: z.string(), tabId: z.string().nullish(), leafId: z.string().nullish(), connected: z.boolean() })) });
const processList = z.object({ worktrees: z.array(z.object({ sessions: z.array(z.object({ paneKey: z.string().nullish(), pid: z.number().nullish() })) })) });
const sentMessage = z.object({ messageId: z.string() });
const inbox = z.object({ messages: z.array(z.object({ id: z.string(), handled: z.boolean() })) });
// Newest first, over all terminals. lgtm asks about a message soon after it was sent.
const INBOX_ROWS = 200;

const overview = z.object({
  worktrees: z.array(
    z.object({
      worktreeId: z.string(),
      hostId: z.string(),
      lastActivityAt: z.number(),
      repo: z.string(),
      path: z.string(),
      branch: z.string().nullish(),
      displayName: z.string(),
      isArchived: z.boolean().nullish(),
      agents: z.array(
        z.object({
          paneKey: z.string(),
          address: z.string().nullish(),
          state: z.enum(['working', 'blocked', 'waiting', 'done']),
          conversationName: z.string().nullish(),
          prompt: z.string().nullish(),
          lastAssistantMessage: z.string().nullish(),
          toolName: z.string().nullish(),
          toolInput: z.string().nullish(),
          mainAgent: z.object({ state: z.string().nullish() }).nullish(),
          interrupted: z.boolean().nullish(),
          hasLivePty: z.boolean().nullish(),
          stateStartedAt: z.number(),
          subagents: z.array(z.object({ id: z.string() })).nullish(),
          activity: z.object({ unread: z.boolean().nullish(), title: z.string().nullish() }).nullish(),
        }),
      ),
    }),
  ),
});

type Row = z.infer<typeof overview>['worktrees'][number]['agents'][number];
function sessionState({ state, interrupted, activity }: Row): SessionState {
  if (state === 'working') return 'working';
  if (state !== 'done') return 'waiting';
  if (interrupted) return 'stopped';
  return activity?.unread ? 'finished' : 'idle';
}

/** While only its helpers work, Orca still names the last tool of the chat itself, which can be long over. */
const doingIn = ({ state, mainAgent, toolName, toolInput }: Row, folder: string) => (state === 'working' && mainAgent?.state === 'working' ? doingOf(toolName, toolInput, folder) : '');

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
    if (!answer.ok) throw new Refused(command, answer.error);
    const result = schema.safeParse(answer.result);
    if (!result.success) throw unknown();
    return result.data;
  }

  const find = async (agent: Agent) =>
    (await ask('agent list', [], agentList)).agents.find((row) => row.paneKey === agent.pane);

  /**
   * lgtm runs without a terminal, so Orca can't tell in which workspace a new one belongs.
   * It goes beside the terminal `beside`, or into the workspace you used last when that one is closed.
   */
  async function openTerminal(title: string, { beside, command }: { beside?: string | undefined; command?: string }) {
    const { worktrees } = await ask('worktree ps', [], overview);
    // Orca names a workspace of several folders in another way.
    const open = worktrees.filter(({ isArchived, hostId, worktreeId }) => !isArchived && hostId === 'local' && !worktreeId.startsWith('folder:'));
    const place = open.find(({ agents }) => beside !== undefined && agents.some(({ address }) => address === beside)) ?? open.sort((a, b) => b.lastActivityAt - a.lastActivityAt)[0];
    if (!place) throw new HostError('Orca has no open workspace, so lgtm can\'t open a terminal. Open a project in Orca and try again');
    const { terminal } = await ask(
      'terminal create',
      [`--worktree=id:${place.worktreeId}`, ...(process.platform === 'win32' ? ['--shell=cmd.exe'] : []), `--title=${title}`, ...(command ? [`--command=${command}`] : [])],
      createdTerminal,
    );
    return { terminal: terminal.handle, pane: terminal.paneKey };
  }

  const closeTerminal = (terminal: string) => ask('terminal close', [`--terminal=${terminal}`, '--tab'], anything);

  return {
    async openTab(url) {
      await ask('tab create', [`--url=${url}`, '--focus'], anything);
    },

    async sessions() {
      const { worktrees } = await ask('worktree ps', [], overview);
      return worktrees.filter(({ isArchived }) => !isArchived).flatMap((place) =>
        place.agents.map((row) => ({
          id: row.paneKey,
          terminal: (row.hasLivePty && row.address) || null,
          project: place.repo,
          folder: place.path,
          workspace: place.displayName,
          branch: place.branch?.replace('refs/heads/', '') ?? '',
          title: row.conversationName || row.activity?.title || '',
          asked: row.prompt ?? '',
          said: row.lastAssistantMessage ?? '',
          doing: doingIn(row, place.path),
          state: sessionState(row),
          since: row.stateStartedAt,
          helperIds: row.subagents?.map(({ id }) => id) ?? [],
        })),
      );
    },

    async show(terminal) {
      await ask('terminal switch', [`--terminal=${terminal}`], anything);
    },

    async startAgent({ role, folder, title, model, beside }) {
      for (const word of [role, model ?? '']) {
        if (!fitsCommand(word)) throw new HostError(`"${word}" can't be used in a command`);
      }
      if (/["%\r\n]/.test(folder)) throw new HostError(`The folder name ${folder} can't be used in a command`);

      const claude = `claude --agent ${role}${model ? ` --model ${model}` : ''}`;
      const command = process.platform === 'win32' ? `cd /d "${folder}" && ${claude}` : `cd '${folder.replaceAll("'", `'\\''`)}' && ${claude}`;
      return openTerminal(title, { beside, command });
    },

    async isReady(agent) {
      const { wait } = await ask(
        'terminal wait',
        [`--terminal=${agent.terminal}`, '--for=tui-idle', `--timeout-ms=${READY_WAIT_MS}`],
        waited,
      ).catch((error: unknown) => {
        if (error instanceof Refused && error.code === 'timeout') return { wait: null };
        throw error;
      });
      if (!wait) return 'starting';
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
      if (last?.role !== 'assistant' || !last.text) return null;
      if (!last.text.endsWith(CUT_MARK)) return { text: last.text, cut: false };

      const start = last.text.slice(0, -CUT_MARK.length).trim();
      const longer = row.lastAssistantMessage?.trim();
      if (!longer?.startsWith(start)) return { text: start, cut: true };
      return { text: longer, cut: longer.length >= LONGEST_MESSAGE - 1 };
    },

    async stopAgent(agent) {
      await closeTerminal(agent.terminal);
    },

    async terminals() {
      const [{ terminals }, { worktrees }] = await Promise.all([ask('terminal list', [], terminalList), ask('diagnostics memory', [], processList)]);
      const pids = new Map(worktrees.flatMap(({ sessions }) => sessions.flatMap(({ paneKey, pid }) => (paneKey && pid ? [[paneKey, pid] as const] : []))));
      return terminals.flatMap(({ handle, tabId, leafId, connected }) => {
        const pid = pids.get(`${tabId}:${leafId}`);
        return connected && pid !== undefined ? [{ terminal: handle, pid }] : [];
      });
    },

    async isRead(message) {
      // Looking here does not take the message away from the chat, and "orchestration check" does.
      const { messages } = await ask('orchestration inbox', [`--limit=${INBOX_ROWS}`], inbox);
      return messages.some(({ id, handled }) => id === message && handled);
    },

    async wake(terminal, subject, body) {
      // Orca wants every message to come from the sender's own terminal. A message stays when that one closes.
      const own = await openTerminal('lgtm', { beside: terminal });
      try {
        const { messageId } = await ask(
          'orchestration send',
          [`--from=${own.terminal}`, `--to=${terminal}`, '--type=handoff', `--subject=${subject}`, `--body=${body}`],
          sentMessage,
        );
        return messageId;
      } catch (error) {
        if (error instanceof HostError && error.message.includes('no live pane')) throw new TerminalClosed('The terminal is closed');
        throw error;
      } finally {
        // The message has gone out, so a tab that stays open is no reason to send it again.
        await closeTerminal(own.terminal).catch(() => {});
      }
    },
  };
}

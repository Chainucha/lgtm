import { execFile } from 'node:child_process';
import { z } from 'zod';
import { doingOf } from './doing.ts';
import { HostError, type SessionState, TerminalClosed, type Terminals } from './host.ts';
import { processes as realProcesses, type Processes } from './processes.ts';
import { ownConfigFolder } from './roles.ts';

const ORCA = process.platform === 'win32' ? 'orca.exe' : 'orca';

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
  z.object({ ok: z.literal(false), error: z.object({ message: z.string() }) }),
]);
const anything = z.unknown();

const createdTerminal = z.object({ terminal: z.object({ handle: z.string() }) });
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

/**
 * Orca gives its terminals a config folder of their own, and Claude doesn't know the agents of lgtm there.
 * The terminal closes when the agent is over, and stays when Claude can't show it, so that you see why.
 */
function attachCommand(id: string): string {
  const own = ownConfigFolder();
  if (process.platform === 'win32') return `set "CLAUDE_CONFIG_DIR=${own ?? ''}" & claude attach ${id} && exit`;
  return `${own ? `env CLAUDE_CONFIG_DIR='${own.replaceAll("'", `'\\''`)}'` : 'env -u CLAUDE_CONFIG_DIR'} claude attach ${id} && exit`;
}

export function orcaHost(run: RunOrca = runOrca, processes: Processes = realProcesses): Terminals {
  /** The terminals in which you look at an agent, by its id. */
  const shownAgents = new Map<string, string>();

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
    return terminal.handle;
  }

  const show = (terminal: string) => ask('terminal switch', [`--terminal=${terminal}`], anything).then(() => {});
  const closeTerminal = (terminal: string) => ask('terminal close', [`--terminal=${terminal}`, '--tab'], anything);

  async function terminals() {
    const [{ terminals }, { worktrees }] = await Promise.all([ask('terminal list', [], terminalList), ask('diagnostics memory', [], processList)]);
    const pids = new Map(worktrees.flatMap(({ sessions }) => sessions.flatMap(({ paneKey, pid }) => (paneKey && pid ? [[paneKey, pid] as const] : []))));
    return terminals.flatMap(({ handle, tabId, leafId, connected }) => {
      const pid = pids.get(`${tabId}:${leafId}`);
      return connected && pid !== undefined ? [{ terminal: handle, pid }] : [];
    });
  }

  /** After a failed "claude attach" only the shell of its terminal is left. */
  async function runsSomething(terminal: string): Promise<boolean> {
    const shell = (await terminals()).find((one) => one.terminal === terminal)?.pid;
    return shell !== undefined && [...(await processes.list()).values()].some(({ parent }) => parent === shell);
  }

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

    show,

    async showAgent({ id }, beside) {
      const known = shownAgents.get(id);
      if (known) {
        try {
          if (await runsSomething(known)) return await show(known);
          await closeTerminal(known);
        } catch {
          // You closed that terminal.
        }
      }
      const terminal = await openTerminal(`lgtm agent ${id}`, { beside, command: attachCommand(id) });
      shownAgents.set(id, terminal);
      await show(terminal);
    },

    terminals,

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
          [`--from=${own}`, `--to=${terminal}`, '--type=handoff', `--subject=${subject}`, `--body=${body}`],
          sentMessage,
        );
        return messageId;
      } catch (error) {
        if (error instanceof HostError && error.message.includes('no live pane')) throw new TerminalClosed('The terminal is closed');
        throw error;
      } finally {
        // The message has gone out, so a tab that stays open is no reason to send it again.
        await closeTerminal(own).catch(() => {});
      }
    },
  };
}

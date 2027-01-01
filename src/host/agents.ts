import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { open, stat } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import { z } from 'zod';
import { isModelName } from '../core/models.ts';
import { transcripts } from './claude.ts';
import { type Agent, AgentGone, type Agents, type AgentState, HostError, NotTrusted, type StartedAgents } from './host.ts';
import { claudeFolder, ownConfigFolder } from './roles.ts';

/** Claude writes its notes and mistakes on the second channel. */
export type RunClaude = (args: string[], folder?: string) => Promise<{ ok: boolean; out: string; err: string }>;

// Windows refuses command lines over 32,767 characters, and Claude puts the text into a longer one of its own.
const LONGEST_TEXT = 30_000;
// Without this, Claude moves an agent that edits files into a worktree of its own, and lgtm would check the wrong folder.
const SETTINGS = JSON.stringify({ worktree: { bgIsolation: 'none' } });
/** One answer is enough for all tasks of a round. */
const KEPT_MS = 1_000;
/** Claude starts a crashed agent again by itself, up to three times with ten seconds between. */
const WITHOUT_PROCESS_MS = 60_000;
/**
 * How long an agent can wait for a command of its own. Claude itself waits up to 10 minutes for one, so an agent leaves its longer tests running.
 * After this it is more likely a program that never ends, such as a server.
 */
const RESTING_MS = 15 * 60_000;
/** Claude goes on by itself when a helper or a command reports, and for a moment before that the agent looks idle. */
const SETTLED_MS = 10_000;
/** lgtm looks every few seconds. Without a look for this long, the computer slept. */
const SLEPT_MS = 30_000;
/** Claude gets this long for one command. */
const COMMAND_MS = 60_000;
const LISTED_TRIES = 10;
/** Claude cuts a name after 200 characters, and that would take away the ending that makes it unique. */
const LONGEST_TITLE = 100;
/** A start is given up after a minute, and Claude may still go on with it. After this long it never lists that agent. */
const NEVER_LISTED_MS = 5 * 60_000;
/** Whoever started an agent has saved it by then, so an agent that nothing uses is a leftover. */
const SAVED_MS = 10_000;
const TAIL = 4 * 1024 * 1024;

/** What a chat, or a terminal of Orca, gives the programs in it. With these an agent would count as a part of that chat. */
const NOT_FOR_AGENTS = /^(ORCA_\w+|CLAUDECODE|CLAUDE_PID|CLAUDE_EFFORT|CLAUDE_CONFIG_DIR|CLAUDE_CODE_(CHILD_\w+|SESSION_\w+|MESSAGING_\w+|ENTRYPOINT|EXECPATH|PLUGIN_DIRS|STARTER_READS_FOLDER_SETTINGS|FORCE_TERMINAL_IMAGES))$/i;

/** An agent on the usual list of Claude sees nothing of the terminal or the chat that lgtm was started from. */
export function agentEnvironment(env: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const own = ownConfigFolder(env);
  return { ...Object.fromEntries(Object.entries(env).filter(([name]) => !NOT_FOR_AGENTS.test(name))), ...(own && { CLAUDE_CONFIG_DIR: own }) };
}

/** What the claude.cmd of npm starts. Node runs a .cmd only through a shell, and a shell would read the work text as commands. */
const BELOW_NPM = 'node_modules/@anthropic-ai/claude-code/bin/claude.exe';

/** The Claude that a terminal would start, but always the program itself. */
export function claudeProgram(path = process.env.PATH ?? '', platform = process.platform): string {
  if (platform !== 'win32') return 'claude';
  const places = path.split(delimiter).filter(Boolean).flatMap((folder) => [join(folder, 'claude.exe'), join(folder, BELOW_NPM)]);
  return places.find((file) => existsSync(file)) ?? 'claude';
}

const runClaude: RunClaude = (args, folder) =>
  new Promise((resolve, reject) => {
    execFile(claudeProgram(), args, { cwd: folder, env: agentEnvironment(), timeout: COMMAND_MS, maxBuffer: 32 * 1024 * 1024, windowsHide: true }, (error, out, err) => {
      // Node says ENOENT also when the folder is gone.
      if (error?.code === 'ENOENT' && folder && !existsSync(folder)) reject(new HostError(`The folder ${folder} is gone`));
      else if (error?.code === 'ENOENT') reject(new HostError('lgtm found no Claude Code that it can start. Install it with its own installer from https://claude.com/claude-code'));
      else if (error?.killed) reject(new HostError('Claude gave no answer within a minute'));
      else resolve({ ok: !error, out, err });
    });
  });

const listed = z.array(z.object({ id: z.string().optional(), sessionId: z.string(), cwd: z.string(), name: z.string().optional(), status: z.string().optional(), state: z.string().optional() }));
type Row = z.infer<typeof listed>[number];

const STATES: Record<string, AgentState> = { busy: 'working', waiting: 'waiting' };

const line = z.object({
  type: z.string(),
  isMeta: z.boolean().optional(),
  origin: z.object({ kind: z.string().optional() }).nullish(),
  isSidechain: z.boolean().optional(),
  message: z.object({ id: z.string().optional(), model: z.string().optional(), content: z.union([z.string(), z.array(z.object({ type: z.string(), text: z.string().optional() }))]) }).optional(),
});

type Line = z.infer<typeof line>;
const linesIn = (lines: string[]): Line[] =>
  lines.flatMap((text) => {
    try {
      return [line.parse(JSON.parse(text))];
    } catch {
      return [];
    }
  });

/** The model behind the last message of the agent. Claude also writes messages of its own, such as "You've hit your limit", and calls their model "<synthetic>". */
export const modelIn = (lines: string[]): string | null =>
  linesIn(lines).findLast(({ type, isSidechain, message }) => type === 'assistant' && !isSidechain && message?.model && !message.model.startsWith('<'))?.message?.model ?? null;

/** What the agent said last, when nothing came after it. Claude writes each piece of one message on a line of its own. */
export function answerIn(lines: string[]): string | null {
  let last: { id: string | undefined; text: string[] } | null = null;
  for (const row of linesIn(lines)) {
    if (row.isMeta || row.isSidechain || !row.message) continue;
    // Tells the agent that a helper or a command ended. It can arrive after the answer, and often Claude says nothing to it.
    if (row.origin?.kind === 'task-notification') continue;
    const { id, content } = row.message;
    if (row.type === 'user') last = null;
    if (row.type !== 'assistant') continue;
    const parts = typeof content === 'string' ? [{ type: 'text', text: content }] : content;
    if (parts.some(({ type }) => type === 'tool_use')) last = null;
    else last = { id, text: [...(last && last.id === id ? last.text : []), ...parts.flatMap((part) => (part.type === 'text' && part.text ? [part.text] : []))] };
  }
  return last?.text.join('\n').trim() || null;
}

/** Windows puts a sign before every quotation mark, and doubles the backslashes in front of it. */
const lengthInCommand = (text: string) => text.length + [...text.matchAll(/\\*"/g)].reduce((sum, [found]) => sum + found.length, 0);

/** Claude also puts one space where a name has several. */
const uniqueName = (title: string) => `${[...title.replace(/\s+/g, ' ')].slice(0, LONGEST_TITLE).join('').trim()} ${randomBytes(3).toString('hex')}`;

/**
 * Measures how long something goes on, by the looks of lgtm. The time that the computer slept doesn't count, so after that it begins again.
 * `asked` is when the look began, because Claude itself can take long to answer. A look that takes longer than Claude may need was a sleep too.
 */
function measure(now: () => number) {
  const seen = new Map<string, { since: number; last: number }>();
  return {
    goesOn(id: string, asked: number): number {
      const known = seen.get(id);
      const slept = known && (asked - known.last >= SLEPT_MS || now() - asked >= COMMAND_MS + SLEPT_MS);
      const since = known && !slept ? known.since : now();
      seen.set(id, { since, last: now() });
      return now() - since;
    },
    ends: (id: string) => void seen.delete(id),
  };
}

type Options = {
  started: StartedAgents;
  /** The agents that a step or an errand holds now. */
  inUse: () => Agent[];
  /** The size in tokens at which a new agent sums up its conversation. Without one Claude decides. */
  compactAt?: () => number | undefined;
  run?: RunClaude;
  projects?: string;
  now?: () => number;
  pause?: (ms: number) => Promise<unknown>;
};

export function claudeAgents({
  started,
  inUse,
  compactAt = () => undefined,
  run = runClaude,
  projects = join(claudeFolder(), 'projects'),
  now = Date.now,
  pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: Options): Agents {
  let kept: { at: number; rows: Promise<Row[]> } | null = null;
  const withoutProcess = measure(now);
  const resting = measure(now);
  const idle = measure(now);
  /** Until when a new agent, by its name, is no leftover. */
  const starting = new Map<string, number>();
  let sweeping: Promise<void> | null = null;
  function forget(name: string): void {
    started.drop(name);
    starting.delete(name);
  }
  /** How long the file of a conversation was when the agent got more text. Everything before that is an older answer. */
  const readTo = new Map<string, number>();
  const transcriptOf = transcripts();

  /** The last lines of a conversation, but none from before `from`. */
  async function endOf(chat: string, from = 0): Promise<string[]> {
    const file = await transcriptOf(chat, [projects]);
    if (!file) return [];
    await using handle = await open(file);
    const { size } = await handle.stat();
    const start = Math.min(size, Math.max(from, size - TAIL));
    const { buffer, bytesRead } = await handle.read(Buffer.alloc(size - start), 0, size - start, start);
    return buffer.toString('utf8', 0, bytesRead).split('\n');
  }

  async function readList(): Promise<Row[]> {
    const { out } = await run(['agents', '--json', '--all']);
    try {
      return listed.parse(JSON.parse(out));
    } catch {
      throw new HostError('Claude answered "claude agents" in a way lgtm doesn\'t know. Claude may have changed');
    }
  }
  const list = () => (kept && now() - kept.at < KEPT_MS ? kept : (kept = { at: now(), rows: readList() })).rows;
  const find = async (id: string) => (await list()).find((row) => row.id === id);

  /** Starts Claude in the background, and gives the short id it answers with. */
  async function inBackground(args: string[], text: string, folder?: string): Promise<{ id: string; err: string }> {
    const length = lengthInCommand(text);
    if (length > LONGEST_TEXT) throw new HostError(`The work text has ${length} characters, the most is ${LONGEST_TEXT}`);
    const { ok, out, err } = await run([...args, '--bg', '--', text], folder);
    kept = null;
    if (err.includes('Workspace not trusted')) throw new NotTrusted(folder ?? '');
    const id = /^backgrounded\W+(\w+)/m.exec(out)?.[1];
    if (!ok || !id) throw new HostError(`Claude did not start the agent. ${(err || out).trim()}`);
    return { id, err };
  }

  /** Says whether Claude doesn't have the agent any more. */
  async function remove(id: string): Promise<boolean> {
    const { ok, out, err } = await run(['rm', id]);
    kept = null;
    withoutProcess.ends(id);
    resting.ends(id);
    idle.ends(id);
    if (ok) return true;
    const said = (err || out).trim();
    // Claude also refuses while its background service is off. Then an agent without a process has stopped already, and still stands on Claude's list.
    const row = said.includes('No session matching') ? undefined : await find(id);
    if (row?.status) throw new HostError(`Claude did not stop the agent. ${said}`);
    return !row;
  }

  async function sweep(): Promise<void> {
    const used = new Set(inUse().map(({ id }) => id));
    // Chosen before the first one goes, because an agent that still starts now can be in use a moment later.
    const left = started.all().filter(({ name, id }) => now() >= (starting.get(name) ?? 0) && !(id && used.has(id)));
    // Side by side, because a new agent waits for this, and Claude can take a minute for one.
    const done = await Promise.allSettled(left.map(async ({ name, at, id }) => {
      // Without an id the start was cut off, and then only the name leads to the agent.
      const found = id ?? (await list()).find((row) => row.name === name)?.id;
      if (found ? await remove(found) : now() - at > NEVER_LISTED_MS) forget(name);
    }));
    const problem = done.find((one) => one.status === 'rejected');
    if (problem) throw problem.reason;
  }
  const removeLeftovers = () => (sweeping ??= sweep().finally(() => (sweeping = null)));

  return {
    async startAgent({ role, folder, title, text, model }) {
      if (model !== undefined && !isModelName(model)) throw new HostError(`"${model}" is no name of a model that lgtm gives to Claude`);
      // Two must not work in one folder, and a start that was cut off can have left one in this folder.
      await removeLeftovers().catch(() => {});
      const name = uniqueName(title);
      starting.set(name, Infinity);
      // Before the start, because lgtm can stop at any moment of it.
      started.add({ name, at: now(), id: null, chat: null });
      try {
        const size = compactAt();
        const { id, err } = await inBackground(['--agent', role, ...(model ? ['--model', model] : []), ...(size ? ['--autocompact', String(size)] : []), '--name', name, '--settings', SETTINGS], text, folder);
        try {
          // Claude only warns, and then does the work without the role.
          if (err.includes('no agent named')) throw new HostError(`Claude knows no agent with the name ${role}`);
          for (let tries = 0; tries < LISTED_TRIES; tries++) {
            const row = await find(id);
            if (row) {
              const agent = { id, chat: row.sessionId };
              started.learned(name, agent);
              starting.set(name, now() + SAVED_MS);
              return agent;
            }
            kept = null;
            await pause(200);
          }
          throw new HostError('Claude started the agent, and does not list it');
        } catch (error) {
          if (await remove(id).catch(() => false)) forget(name);
          throw error;
        }
      } catch (error) {
        starting.delete(name);
        throw error;
      }
    },

    async look({ id }) {
      const asked = now();
      // An agent from before lgtm used the background of Claude has no id.
      const row = id ? await find(id) : undefined;
      if (row?.status) {
        withoutProcess.ends(id);
        // "blocked" says that its last message asks you for something. While it asks for a permission, its status is "waiting".
        const rests = row.status === 'busy' && (row.state === 'done' || row.state === 'blocked');
        if (row.status !== 'idle') idle.ends(id);
        if (rests) return resting.goesOn(id, asked) < RESTING_MS ? 'resting' : 'idle';
        resting.ends(id);
        if (row.status === 'idle') return idle.goesOn(id, asked) < SETTLED_MS ? 'resting' : 'idle';
        const state = STATES[row.status];
        if (!state) throw new HostError(`Claude says "${row.status}" about an agent, and lgtm doesn't know that. Claude may have changed`);
        return state;
      }
      if (row?.state === 'done') return 'idle';
      if (row?.state !== 'working' && row?.state !== 'blocked') return 'gone';
      // Its process is about to start, for the first time or again after a crash.
      return withoutProcess.goesOn(id, asked) < WITHOUT_PROCESS_MS ? 'working' : 'gone';
    },

    readAnswer: async ({ chat }) => answerIn(await endOf(chat, readTo.get(chat))),
    readModel: async ({ chat }) => modelIn(await endOf(chat)),

    async tellAgent({ id, chat }, text) {
      const row = id ? await find(id) : undefined;
      if (!row) throw new AgentGone('The agent is gone');
      resting.ends(id);
      idle.ends(id);
      // Claude makes a copy of a conversation that still runs. A stopped one goes on with the options of its start, also with its model.
      await run(['stop', id]);
      const file = await transcriptOf(chat, [projects]);
      if (file) readTo.set(chat, (await stat(file)).size);
      try {
        const again = await inBackground(['--resume', chat], text, row.cwd);
        if (again.id === id) return;
        // The copy has another name, so it stands on the list on its own until it is gone.
        started.add({ name: again.id, at: now(), id: again.id, chat: null });
        if (await remove(again.id).catch(() => false)) forget(again.id);
        throw new HostError('Claude began a copy of the conversation in place of going on with it');
      } catch (error) {
        // The agent never got the text, so what it said before is still its answer.
        readTo.delete(chat);
        throw error;
      }
    },

    async stopAgent({ id }) {
      const known = started.all().find((one) => one.id === id);
      if (known && (await remove(id))) forget(known.name);
    },

    removeLeftovers,
  };
}

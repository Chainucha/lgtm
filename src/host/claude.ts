import { readdirSync, realpathSync } from 'node:fs';
import { open, readdir, readFile, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, isAbsolute, join } from 'node:path';
import { z } from 'zod';
import { readMark } from '../core/parts.ts';
import { doingOf } from './doing.ts';
import { type Chat, type Helper, type Run, type Runs, type StartedAgent } from './host.ts';
import { type Process, processes as realProcesses, type Processes } from './processes.ts';

// These files belong to Claude Code and can change with any version. Each shape names only what lgtm uses.
// Beside them are "<pid>.<hash>.key" files. Those are secrets, so only names that fit SESSION_FILE are ever opened.
const SESSION_FILE = /^\d+\.json$/;
const HELPER_FILE = /^agent-([\w-]+)\.jsonl$/;

const sessionFile = z.object({
  pid: z.number().int().positive(),
  sessionId: z.string().regex(/^[\w-]+$/),
  cwd: z.string().refine(isAbsolute),
  startedAt: z.number(),
  entrypoint: z.string().nullish(),
  kind: z.string().nullish(),
  name: z.string().nullish(),
  nameSource: z.string().nullish(),
  // `shell` means its turn is over, and a command that it started still runs.
  status: z.enum(['busy', 'idle', 'waiting', 'shell']),
  statusUpdatedAt: z.number(),
});
type SessionFile = z.infer<typeof sessionFile>;

const helperFile = z.object({
  agentType: z.string(),
  description: z.string(),
  model: z.string().nullish(),
  parentAgentId: z.string().nullish(),
  finished: z.boolean().nullish(),
});

const entry = z.object({
  type: z.string(),
  aiTitle: z.string().optional(),
  isMeta: z.boolean().optional(),
  isSidechain: z.boolean().optional(),
  isCompactSummary: z.boolean().optional(),
  origin: z.object({ kind: z.string() }).optional(),
  message: z.object({ content: z.union([z.string(), z.array(z.object({ type: z.string(), text: z.string().optional(), name: z.string().optional(), input: z.unknown().optional() }))]) }).optional(),
});

const WHERE: Record<string, Chat['where']> = { cli: 'terminal', 'claude-vscode': 'editor' };
const STATES = { busy: 'working', waiting: 'waiting', idle: 'idle', shell: 'idle' } as const;

const DAY_MS = 24 * 3_600_000;
const SILENT_MS = 10 * 60_000;
// Claude marks a helper as finished up to 2 seconds before or after its last line.
const FINISH_MS = 5_000;
// A chat writes its file seconds after its process started, so a process that started later is another program.
const START_MS = 5_000;
// Without a look for this long, a process could have ended and another one could have got its number.
const TRUSTED_MS = 60_000;
/** A list of processes that failed fails for the next questions too, because asking for it is slow. */
const FAILED_MS = 30_000;
// Of 99 real chats, 98 had their last question to Claude within this much of the end. Some files are over 50 MB.
const TAIL = 4 * 1024 * 1024;

/** The folders where Claude can keep its files. Each one is there once, also when one is a link to another. */
export function configFolders(env: NodeJS.ProcessEnv = process.env, home = homedir()): string[] {
  const apps = env.APPDATA ?? (process.platform === 'darwin' ? join(home, 'Library/Application Support') : env.XDG_CONFIG_HOME ?? join(home, '.config'));
  const profiles = join(apps, 'orca/claude-profiles');
  let names: string[] = [];
  try {
    names = readdirSync(profiles);
  } catch {
    // Orca has no profiles here.
  }
  return realFolders([join(home, '.claude'), ...(env.CLAUDE_CONFIG_DIR ? [env.CLAUDE_CONFIG_DIR] : []), ...names.map((name) => join(profiles, name, 'home'))]);
}

const realFolders = (folders: string[]) => [
  ...new Set(
    folders.flatMap((folder) => {
      try {
        return realpathSync(folder);
      } catch {
        return [];
      }
    }),
  ),
];

/** A folder that isn't there has no files. A folder that can't be read is an error. */
const namesIn = (folder: string) =>
  readdir(folder).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT') return [];
    throw error;
  });

async function readJson<T>(file: string, schema: z.ZodType<T>): Promise<T | null> {
  try {
    return schema.parse(JSON.parse(await readFile(file, 'utf8')));
  } catch {
    return null;
  }
}

/** The processes that a process runs in, the nearest first. */
function parentsOf(process: Process, all: Map<number, Process>): (Process & { pid: number })[] {
  const parents: (Process & { pid: number })[] = [];
  let child = process;
  while (parents.length < 50) {
    const parent = all.get(child.parent);
    // A "parent" that is younger than its child only got the number of the real one.
    if (!parent || parent.startedAt > child.startedAt) break;
    parents.push({ ...parent, pid: child.parent });
    child = parent;
  }
  return parents;
}
const runsInOrca = (process: Process, all: Map<number, Process>) => parentsOf(process, all).some(({ name }) => /^orca/i.test(name));

/** A process that only got the number of an ended chat started later than that chat wrote its file. */
const isChat = (process: Pick<Process, 'startedAt'>, file: Pick<SessionFile, 'startedAt'>) => process.startedAt <= file.startedAt + START_MS;

type Words = { title?: string; asked?: string; said?: string; tool?: { name: string; input: string } };

/** What a tool works on, for those of which lgtm says more than their name. */
const toolInput = z.object({ file_path: z.string(), notebook_path: z.string(), command: z.string() }).partial().catch({});

/** What the last lines of a transcript tell. The caller cuts them out of the file, so the first one can be half a line. */
function wordsOf(lines: string[]): Words {
  const words: Words = {};
  for (const line of lines) {
    let row: z.infer<typeof entry>;
    try {
      row = entry.parse(JSON.parse(line));
    } catch {
      continue;
    }
    if (row.type === 'ai-title' && row.aiTitle) words.title = row.aiTitle;
    if (row.isMeta || row.isSidechain || row.isCompactSummary || !row.message) continue;
    const { content } = row.message;
    const tool = typeof content !== 'string' && row.type === 'assistant' ? content.findLast((part) => part.type === 'tool_use' && part.name) : undefined;
    if (tool) {
      const { file_path, notebook_path, command } = toolInput.parse(tool.input);
      words.tool = { name: tool.name!, input: file_path ?? notebook_path ?? command ?? '' };
    }
    const text = (typeof content === 'string' ? content : content.flatMap((part) => (part.type === 'text' ? (part.text ?? []) : [])).join('\n')).trim();
    if (!text) continue;
    if (row.type === 'assistant') words.said = text;
    if (row.type === 'user') words.asked = askedIn(text, row.origin?.kind) ?? words.asked;
  }
  return words;
}

/** Claude also writes its own notes, such as the end of a helper, as if you said them. Those give null. */
function askedIn(text: string, from: string | undefined): string | null {
  const command = /<command-name>(.*?)<\/command-name>/s.exec(text)?.[1];
  if (from === 'human') return command ? `${command} ${/<command-args>(.*?)<\/command-args>/s.exec(text)?.[1] ?? ''}`.trim() : text;
  return from || /^<[a-z]|^\[Request interrupted/.test(text) ? null : text;
}

async function helpersIn(folder: string, now: number): Promise<Pick<Chat, 'helpers' | 'helpersUnreadable'>> {
  let names: string[];
  try {
    names = await namesIn(folder);
  } catch {
    return { helpers: [], helpersUnreadable: true };
  }
  const found = await Promise.all(
    names.map(async (name): Promise<Helper | 'unreadable' | null> => {
      const id = HELPER_FILE.exec(name)?.[1];
      if (!id) return null;
      const about = join(folder, `agent-${id}.meta.json`);
      const [file, mark, helper] = await Promise.all([stat(join(folder, name)).catch(() => null), stat(about).catch(() => null), readJson(about, helperFile)]);
      if (file && now - file.mtimeMs > DAY_MS) return null;
      if (!file || !mark || !helper) return 'unreadable';
      const quiet = now - file.mtimeMs > SILENT_MS;
      return {
        id,
        parent: helper.parentAgentId ?? null,
        type: helper.agentType,
        ...readMark(helper.description),
        model: helper.model ?? null,
        startedAt: Math.round(file.birthtimeMs),
        heardAt: Math.round(file.mtimeMs),
        // You can give a finished helper more work. Then it writes again while the old mark is still there.
        state: helper.finished && file.mtimeMs <= mark.mtimeMs + FINISH_MS ? 'finished' : quiet ? 'silent' : 'working',
      };
    }),
  );
  const helpers = found.filter((helper) => helper !== null && helper !== 'unreadable').sort((a, b) => a.startedAt - b.startedAt);
  const known = new Set(helpers.map(({ id }) => id));
  // A helper writes nothing while it waits for one it started itself.
  const waited = new Set(helpers.filter(({ state }) => state === 'working').map(({ parent }) => parent));
  return {
    helpers: helpers.map((helper) => ({
      ...helper,
      parent: helper.parent !== null && known.has(helper.parent) ? helper.parent : null,
      state: helper.state === 'silent' && waited.has(helper.id) ? 'working' : helper.state,
    })),
    helpersUnreadable: found.includes('unreadable'),
  };
}

/** Skips a file that doesn't fit. When not even one file of a living process fits, Claude has changed them. */
async function readSessions(configs: string[], { isAlive }: Processes): Promise<SessionFile[]> {
  const names = await Promise.all(configs.map(async (config) => (await namesIn(join(config, 'sessions'))).filter((name) => SESSION_FILE.test(name)).map((name) => join(config, 'sessions', name))));
  const alive = names.flat().filter((file) => isAlive(parseInt(basename(file), 10)));
  const files = (await Promise.all(alive.map((file) => readJson(file, sessionFile)))).filter((file) => file !== null);
  if (alive.length && !files.length) throw new Error("Claude's session files are not as lgtm knows them");
  return files;
}

type Options = { folders?: () => string[]; processes?: Processes; now?: () => number };

/** Unlike the list of chats it is right at the moment you ask. Only `isClaude` remembers its answers, for a minute, and a list that failed for half of that. It throws when it can't tell which chats run. */
export function claudeRuns({ folders = configFolders, processes = realProcesses, now = Date.now }: Options = {}): Runs {
  const known = new Map<number, { startedAt: number; until: number; isClaude: Promise<boolean> }>();

  /** The newest file with this number, because an ended chat can have left one in another folder. One that this computer can't even look at counts only when there is no other. Claude writes it in place, so `file` is null while only a part of it is there. Then `startedAt` is its last change. */
  async function sessionOf(pid: number): Promise<{ file: SessionFile | null; startedAt: number } | undefined> {
    const found = await Promise.all(folders().map(async (config) => {
      const path = join(config, 'sessions', `${pid}.json`);
      const changedAt = await stat(path).then(({ mtimeMs }) => mtimeMs, (error: NodeJS.ErrnoException) => (error.code === 'ENOENT' ? null : Infinity));
      if (changedAt === null) return [];
      const file = await readJson(path, sessionFile);
      return [{ file, startedAt: file?.startedAt ?? changedAt }];
    }));
    const all = found.flat();
    return all.filter(({ startedAt }) => startedAt !== Infinity).sort((a, b) => b.startedAt - a.startedAt)[0] ?? all[0];
  }

  return {
    async all() {
      const files = await readSessions(folders(), processes);
      if (!files.length) return [];
      const all = await processes.list();
      return files.flatMap((file): Run[] => {
        const process = all.get(file.pid);
        if (!process || !isChat(process, file)) return [];
        return [{ chat: file.sessionId, pid: file.pid, parents: parentsOf(process, all).map(({ pid }) => pid), idleSince: STATES[file.status] === 'idle' ? file.statusUpdatedAt : null }];
      });
    },
    async chatOf(pid) {
      // The file stays behind when Claude is stopped the hard way.
      if (!processes.isAlive(pid)) return null;
      const newest = await sessionOf(pid);
      return newest ? newest.file?.sessionId : null;
    },
    async isClaude(pid) {
      const file = processes.isAlive(pid) && (await sessionOf(pid));
      if (!file) return false;
      const { startedAt } = file;
      const last = known.get(pid);
      if (last?.startedAt === startedAt && now() < last.until) return last.isClaude;
      const isClaude = processes.list().then((all) => {
        const process = all.get(pid);
        return process !== undefined && isChat(process, file);
      });
      const answer = { startedAt, until: now() + TRUSTED_MS, isClaude };
      known.set(pid, answer);
      isClaude.catch(() => void (answer.until = now() + FAILED_MS));
      return isClaude;
    },
  };
}

/** Finds the file with the words of a chat in the given folders of projects, and remembers where it is. */
export function transcripts() {
  const found = new Map<string, string>();
  return async (id: string, projects: string[]): Promise<string | null> => {
    const known = found.get(id);
    if (known && (await stat(known).catch(() => null))) return known;
    const places = (await Promise.all(projects.map(async (folder) => (await namesIn(folder)).map((name) => join(folder, name, `${id}.jsonl`))))).flat();
    const there = await Promise.all(places.map((file) => stat(file).then(() => file, () => null)));
    const file = there.find((one) => one !== null) ?? null;
    if (file) found.set(id, file);
    return file;
  };
}

/** Gives every Claude chat that runs on this computer. One that is open in two windows is there twice. `ofTasks` are the chats of open tasks. It only reads. It throws when it can't tell which chats run. */
export function claudeChats({ agents = () => [], ofTasks = () => [], folders = configFolders, processes = realProcesses, now = Date.now }: Options & { agents?: () => StartedAgent[]; ofTasks?: () => string[] } = {}): () => Promise<Chat[]> {
  const running = new Map<number, { startedAt: number; inOrca: boolean; at: number }>();
  const transcriptOf = transcripts();
  const read = new Map<string, { end: number; words: Words }>();

  /** Leaves out a process that only got the number of an ended chat. Asking for all processes is slow, so it happens only for a new number. */
  async function onlyClaude(files: SessionFile[]): Promise<{ file: SessionFile; inOrca: boolean }[]> {
    const pids = new Set(files.map(({ pid }) => pid));
    for (const [pid, { at }] of running) if (!pids.has(pid) || now() - at > TRUSTED_MS) running.delete(pid);
    if (files.some(({ pid }) => !running.has(pid))) {
      const all = await processes.list();
      for (const pid of pids) {
        const process = all.get(pid);
        if (process) running.set(pid, { startedAt: process.startedAt, inOrca: runsInOrca(process, all), at: now() });
      }
    }
    return files.flatMap((file) => {
      const process = running.get(file.pid);
      if (!process) return [];
      process.at = now();
      return isChat(process, file) ? { file, inOrca: process.inOrca } : [];
    });
  }

  /** The first time it reads the end of the file, and after that only what is new. */
  async function lastWords(file: string): Promise<Words> {
    let known = read.get(file);
    try {
      await using handle = await open(file);
      const { size } = await handle.stat();
      if (known && known.end > size) known = undefined;
      const from = Math.max(known?.end ?? 0, size - TAIL);
      const { buffer, bytesRead } = await handle.read(Buffer.alloc(size - from), 0, size - from, from);
      // Claude may be writing the last line right now, so it waits for the next look.
      const whole = buffer.subarray(0, bytesRead).lastIndexOf('\n') + 1;
      const words = { ...known?.words, ...wordsOf(buffer.toString('utf8', 0, whole).split('\n')) };
      read.set(file, { end: from + whole, words });
      return words;
    } catch {
      return known?.words ?? {};
    }
  }

  return async () => {
    // Before the chats, so an agent that is removed meanwhile doesn't look like a chat of yours.
    const started = agents();
    // Claude lists an agent a moment before lgtm knows its chat.
    const isStarted = ({ kind, name, sessionId }: SessionFile) => kind === 'bg' && started.some((one) => (one.id === null ? one.name === name : one.chat === sessionId));
    // Orca tells the words of its chats. When it no longer lists the chat of a task, the end of the transcript still says why that one stopped.
    const withWords = new Set(ofTasks());
    const configs = folders();
    const projects = realFolders(configs.map((config) => join(config, 'projects')));
    const files = await onlyClaude(await readSessions(configs, processes));
    return Promise.all(
      files.map(async ({ file, inOrca }): Promise<Chat> => {
        const isAgent = isStarted(file);
        const transcript = await transcriptOf(file.sessionId, projects);
        const words: Words = transcript && (isAgent || !inOrca || withWords.has(file.sessionId)) ? await lastWords(transcript) : {};
        const helpers = transcript ? await helpersIn(join(transcript.slice(0, -'.jsonl'.length), 'subagents'), now()) : { helpers: [], helpersUnreadable: false };
        return {
          id: file.sessionId,
          pid: file.pid,
          folder: file.cwd,
          where: isAgent ? 'agent' : inOrca ? 'orca' : (WHERE[file.entrypoint ?? ''] ?? 'elsewhere'),
          // Claude makes up a name such as "shop-3f" until it knows what the chat is about.
          // The ending of an agent's name is only for lgtm.
          title: isAgent ? (file.name ?? '').replace(/ \w+$/, '') : (file.nameSource !== 'derived' && file.name) || words.title || '',
          asked: words.asked ?? '',
          said: words.said ?? '',
          doing: isAgent && file.status === 'busy' ? doingOf(words.tool?.name, words.tool?.input, file.cwd) : '',
          state: isAgent && file.status === 'shell' ? 'working' : STATES[file.status],
          since: file.statusUpdatedAt,
          ...helpers,
        };
      }),
    );
  };
}

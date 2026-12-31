import { type Agent, type AgentState, type Chat, type Host, HostError, type Run, type Runs, type Session } from './host.ts';

/** What waits at lgtm for a message, as the server takes it. */
type Listen = (listener: { id: string; chat: string; claude: number; terminal: string | null }, signal: AbortSignal) => Promise<string | null>;

/** What was going on has done its part. */
export const settled = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** Stands in for Orca and Claude in tests. Each agent stays at work until the test says what happens to it. */
export function fakeHost() {
  const agents = new Map<string, { role: string; folder: string; title: string; model?: string; ran: string | null; told: string[]; state: AgentState; answer: string | null; closed: boolean }>();
  const wakes: { terminal: string | null; subject: string; body: string }[] = [];
  /** The Claude processes, by number. A chat that another one started inside itself has that one in `inside`. */
  const chats = new Map<number, { terminal: string | null; chat: string; idleSince: number | null; inside?: number; said?: string }>();
  /** The hooks that wait at lgtm, by process. */
  const listening = new Map<number, AbortController>();
  let reads = true;
  let hooksOn = true;
  let broken: string | null = null;
  let sessions: Session[] = [];
  const works = () => {
    if (broken) throw new HostError(broken);
  };
  let opened = 0;
  const runs: Runs = {
    all: async () => [...chats].map(([pid, { chat, idleSince, inside }]): Run => ({ chat, pid, parents: inside ? [inside, inside * 10, 1] : [pid * 10, 1], idleSince })),
    chatOf: async (pid) => chats.get(pid)?.chat ?? null,
    isClaude: async (pid) => chats.has(pid),
  };
  const get = (agent: Agent) => agents.get(agent.id)!;
  const shown: { agent: string; beside: string | undefined }[] = [];

  const host: Host = {
    async openTab() {},
    async sessions() {
      works();
      return sessions;
    },
    async show() {},
    async showAgent({ id }, beside) {
      works();
      shown.push({ agent: id, beside });
    },
    async startAgent({ role, folder, title, text, model }) {
      works();
      const id = `agent-${agents.size + 1}`;
      agents.set(id, { role, folder, title, ...(model && { model }), ran: null, told: [text], state: 'working', answer: null, closed: false });
      return { id, chat: `chat of ${id}` };
    },
    async tellAgent(agent, text) {
      works();
      Object.assign(get(agent), { state: 'working', answer: null });
      get(agent).told.push(text);
    },
    look: async (agent) => agents.get(agent.id)?.state ?? 'gone',
    readAnswer: async (agent) => get(agent).answer,
    readModel: async (agent) => agents.get(agent.id)?.ran ?? null,
    async stopAgent(agent) {
      const known = agents.get(agent.id);
      if (known) known.closed = true;
    },
    async removeLeftovers() {},
  };

  const newest = () => [...agents.values()].at(-1)!;
  function opens(terminal: string | null, chat = `chat of ${terminal}`, idleSince: number | null = null): number {
    const pid = 101 + opened++;
    chats.set(pid, { terminal, chat, idleSince });
    return pid;
  }
  return {
    host,
    runs,
    wakes,
    shown,
    /** What Claude's own files say about the chats that run now. */
    chats: async () => [...chats].map(([pid, { chat, idleSince, terminal, said = '' }]): Chat => ({
      id: chat, pid, folder: 'C:/shop', where: terminal ? 'orca' : 'terminal', title: '', asked: '', said, doing: '', state: idleSince === null ? 'working' : 'idle', since: idleSince ?? 0, helpers: [], helpersUnreadable: false,
    })),
    /** Opens a chat in a terminal, or outside Orca without one, and gives the number of its process. */
    opens,
    /** Opens a chat with a command of another chat. */
    opensInside(outer: number, chat: string): number {
      const pid = opens(chats.get(outer)!.terminal, chat);
      chats.get(pid)!.inside = outer;
      return pid;
    },
    /** Claude ends the hooks of a chat with it. */
    closes(pid: number): void {
      chats.delete(pid);
      listening.get(pid)?.abort();
      listening.delete(pid);
    },
    /** What "/clear" does: the same process begins another chat. */
    clears: (pid: number, chat: string) => void (chats.get(pid)!.chat = chat),
    /** The chat has nothing to do from now on. */
    idles: (pid: number, said = '') => void Object.assign(chats.get(pid)!, { idleSince: Date.now(), said }),
    works: (pid: number) => void (chats.get(pid)!.idleSince = null),
    chatIn: (pid: number) => chats.get(pid)?.chat ?? null,
    /**
     * What the hooks of Claude do after a turn: each chat that has none begins to listen. A chat that hears something reads it with `read`,
     * unless the test said that it reads nothing.
     */
    async hears(listen: Listen, read: (pid: number, task: string) => Promise<unknown>): Promise<void> {
      if (!hooksOn) return;
      for (const [pid, { chat, terminal, inside }] of chats) {
        if (listening.has(pid) || inside) continue;
        const line = new AbortController();
        listening.set(pid, line);
        void listen({ id: `${pid}/${wakes.length}/${Date.now()}`, chat, claude: pid, terminal }, line.signal).then(async (text) => {
          if (listening.get(pid) === line) listening.delete(pid);
          if (text === null) return;
          const [, subject = '', body = ''] = text.split('\n');
          wakes.push({ terminal, subject, body });
          if (reads) await read(pid, /history (\d+)/.exec(body)![1]!);
        });
      }
      await settled();
    },
    /** lgtm stopped, so every hook that waited has to ask again. */
    hangsUp: () => listening.clear(),
    /** Whether the chats have their hooks from now on. */
    hooks(on: boolean): void {
      hooksOn = on;
      for (const line of listening.values()) line.abort();
      listening.clear();
    },
    /** The chat in a terminal. */
    pidIn: (terminal: string) => [...chats].find(([, one]) => one.terminal === terminal)?.[0] ?? null,
    /** From now on a chat takes its messages and does not read them. */
    readsNothing: (now = true) => void (reads = !now),
    agents: () => [...agents.values()],
    newest,
    /** What Claude calls the model that the newest agent runs on. */
    runsOn: (ran: string) => Object.assign(newest(), { ran }),
    says: (text: string) => Object.assign(newest(), { state: 'idle', answer: text }),
    /** Its turn is over, and a command that it started still runs. */
    rests: (text: string) => Object.assign(newest(), { state: 'resting', answer: text }),
    becomes: (state: AgentState) => Object.assign(newest(), { state }),
    /** The chats that Orca lists. */
    lists: (...chats: Partial<Session>[]) => {
      sessions = chats.map((chat) => ({ id: 'pane-1', terminal: 'main-1', project: 'shop', folder: 'C:/shop', workspace: 'shop', branch: '', title: '', asked: '', said: '', doing: '', state: 'idle', since: 0, helperIds: [], ...chat }));
    },
    breaks: (reason: string | null) => {
      broken = reason;
    },
  };
}

import { type Agent, type AgentState, type Host, HostError, type Run, type Runs, type Session, TerminalClosed } from './host.ts';

/** Stands in for Orca and Claude in tests. Each agent stays at work until the test says what happens to it. */
export function fakeHost() {
  const agents = new Map<string, { role: string; folder: string; title: string; model?: string; ran: string | null; told: string[]; state: AgentState; answer: string | null; closed: boolean }>();
  const wakes: { terminal: string; subject: string; body: string }[] = [];
  /** The Claude processes, by number. The shell of a terminal has ten times the number of its chat. */
  const chats = new Map<number, { terminal: string | null; chat: string; idleSince: number | null }>();
  const read = new Set<string>();
  let reads = true;
  let inboxBroken = false;
  let broken: string | null = null;
  let sessions: Session[] = [];
  const works = () => {
    if (broken) throw new HostError(broken);
  };
  // Orca still takes a message for a terminal that it knew once, and nobody gets it.
  const known = new Set<string>();
  const runs: Runs = {
    all: async () => [...chats].map(([pid, { chat, idleSince }]): Run => ({ chat, pid, parents: [pid * 10, 1], idleSince })),
    chatOf: async (pid) => chats.get(pid)?.chat ?? null,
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
    async terminals() {
      works();
      return [...chats].flatMap(([pid, { terminal }]) => (terminal ? [{ terminal, pid: pid * 10 }] : []));
    },
    async wake(terminal, subject, body) {
      works();
      if (!known.has(terminal)) throw new TerminalClosed('The terminal is closed');
      wakes.push({ terminal, subject, body });
      return String(wakes.length);
    },
    async isRead(message) {
      if (inboxBroken) throw new HostError('Orca gave no answer');
      return reads || read.has(message);
    },
  };

  const newest = () => [...agents.values()].at(-1)!;
  return {
    host,
    runs,
    wakes,
    shown,
    /** Opens a chat in a terminal, or outside Orca without one, and gives the number of its process. */
    opens(terminal: string | null, chat = `chat of ${terminal}`, idleSince: number | null = null): number {
      const pid = 100 + known.size + chats.size;
      if (terminal) known.add(terminal);
      chats.set(pid, { terminal, chat, idleSince });
      return pid;
    },
    closes: (pid: number) => void chats.delete(pid),
    /** What "/clear" does: the same process begins another chat. */
    clears: (pid: number, chat: string) => void (chats.get(pid)!.chat = chat),
    /** Orca gives the terminal of a running chat another name. */
    renames(pid: number, terminal: string): void {
      known.add(terminal);
      chats.get(pid)!.terminal = terminal;
    },
    breaksReading: (now: boolean) => void (inboxBroken = now),
    /** The chat has nothing to do from now on. */
    idles: (pid: number) => void (chats.get(pid)!.idleSince = Date.now()),
    /** The chat in a terminal. */
    pidIn: (terminal: string) => [...chats].find(([, one]) => one.terminal === terminal)?.[0] ?? null,
    /** From now on a message stays unread, until `readsNow`. */
    readsNothing: () => void (reads = false),
    readsNow: (message = String(wakes.length)) => void read.add(message),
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

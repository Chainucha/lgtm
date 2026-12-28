import { type Agent, type AgentState, type Answer, type Host, HostError, type Session } from './host.ts';

/** Stands in for Orca in tests. Each agent stays at work until the test says what happens to it. */
export function fakeHost() {
  const agents = new Map<string, { role: string; folder: string; beside: string | undefined; told: string[]; state: AgentState; answer: Answer | null; closed: boolean }>();
  const wakes: { terminal: string; subject: string; body: string }[] = [];
  let broken: string | null = null;
  let sessions: Session[] = [];
  let start: 'starting' | 'waiting' | 'ready' = 'ready';
  const works = () => {
    if (broken) throw new HostError(broken);
  };
  const get = (agent: Agent) => agents.get(agent.terminal)!;

  const host: Host = {
    async openTab() {},
    async sessions() {
      works();
      return sessions;
    },
    async show() {},
    async startAgent({ role, folder, beside }) {
      works();
      const terminal = `agent-${agents.size + 1}`;
      agents.set(terminal, { role, folder, beside, told: [], state: 'idle', answer: null, closed: false });
      return { terminal, pane: terminal };
    },
    isReady: async () => start,
    async giveWork(agent, text) {
      works();
      Object.assign(get(agent), { state: 'working', answer: null });
      get(agent).told.push(text);
    },
    look: async (agent) => get(agent).state,
    readAnswer: async (agent) => get(agent).answer,
    async stopAgent(agent) {
      get(agent).closed = true;
    },
    async wake(terminal, subject, body) {
      works();
      wakes.push({ terminal, subject, body });
    },
  };

  const newest = () => [...agents.values()].at(-1)!;
  return {
    host,
    wakes,
    agents: () => [...agents.values()],
    newest,
    says: (text: string, cut = false) => Object.assign(newest(), { state: 'idle', answer: { text, cut } }),
    becomes: (state: AgentState) => Object.assign(newest(), { state }),
    /** The chats that Orca lists. */
    lists: (...chats: Partial<Session>[]) => {
      sessions = chats.map((chat) => ({ id: 'pane-1', terminal: 'main-1', project: 'shop', folder: 'C:/shop', workspace: 'shop', branch: '', title: '', asked: '', said: '', doing: '', state: 'idle', since: 0, helperIds: [], ...chat }));
    },
    starts: (how: typeof start) => {
      start = how;
    },
    breaks: (reason: string | null) => {
      broken = reason;
    },
  };
}

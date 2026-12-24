/** What lgtm needs from the program that runs the agents. Only this folder knows which program that is. */
export type Agent = { terminal: string; pane: string };

/** `waiting` means the agent needs a person, for example to allow a command. `gone` means its process ended. */
export type AgentState = 'working' | 'waiting' | 'idle' | 'gone';

/** `cut` means the host kept only the start of a long reply. */
export type Answer = { text: string; cut: boolean };

/** `finished` means there is something new you have not looked at. `stopped` means it was interrupted halfway. */
export type SessionState = 'waiting' | 'working' | 'finished' | 'stopped' | 'idle';

/** One chat with an agent, whoever started it. `terminal` is null when its terminal is closed. */
export type Session = {
  id: string;
  terminal: string | null;
  project: string;
  folder: string;
  workspace: string;
  branch: string;
  title: string;
  asked: string;
  said: string;
  state: SessionState;
  since: number;
};

export type Host = {
  openTab(url: string): Promise<void>;
  sessions(): Promise<Session[]>;
  /** Brings a terminal to the front. */
  show(terminal: string): Promise<void>;
  /** Opens the agent. It can take work once `isReady` says so. */
  startAgent(start: { role: string; folder: string; title: string; model?: string }): Promise<Agent>;
  /** `waiting` means Claude asks you something first, for example whether you trust the folder. */
  isReady(agent: Agent): Promise<'starting' | 'waiting' | 'ready'>;
  giveWork(agent: Agent, text: string): Promise<void>;
  look(agent: Agent): Promise<AgentState>;
  /** The agent's reply to the last thing it was told, or null while there is none. */
  readAnswer(agent: Agent): Promise<Answer | null>;
  stopAgent(agent: Agent): Promise<void>;
  /** Hands a message to a main terminal once it is idle, so it never lands in text you are typing. */
  wake(terminal: string, subject: string, body: string): Promise<void>;
};

export const TERMINAL_CLOSED = 'The terminal of this task is closed';

export class HostError extends Error {}

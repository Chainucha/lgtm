import type { Mark } from '../core/parts.ts';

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
  /** What it does right now, such as "Edits Sidebar.tsx". Empty when it does not work, or when Orca doesn't say. */
  doing: string;
  state: SessionState;
  since: number;
  /** The ids of its helpers, as far as Orca knows them. They have the same ids in Claude's own files. */
  helperIds: string[];
};

/** An agent that a chat, or another helper, started to do a part of the work. */
export type Helper = {
  id: string;
  /** The helper that started it. Null when the chat did, or when Claude doesn't say which helper it was. */
  parent: string | null;
  type: string;
  /** What it does, without the mark. */
  about: string;
  /** The parts of a task it works on, when its description says so. */
  mark?: Mark;
  model: string | null;
  startedAt: number;
  /** When it last wrote something down. */
  heardAt: number;
  /**
   * `finished`: Claude marked it so, and it wrote nothing after that.
   * `working`: not marked, and it, or a helper it started, wrote something in the last 10 minutes. That it works is likely, not sure.
   * `silent`: not marked, and nothing was written for 10 minutes. It may have stopped, or run one long command.
   */
  state: 'working' | 'finished' | 'silent';
};

/** A Claude chat that runs now, read from Claude's own files. */
export type Chat = {
  id: string;
  folder: string;
  /** `elsewhere` means outside Orca, and Claude doesn't tell for sure where. */
  where: 'orca' | 'terminal' | 'editor' | 'elsewhere';
  title: string;
  /** Both are empty for a chat in Orca, because Orca tells them. */
  asked: string;
  said: string;
  state: 'working' | 'waiting' | 'idle';
  since: number;
  helpers: Helper[];
  /** Some of its helpers could not be read, so there are more than `helpers` shows. */
  helpersUnreadable: boolean;
};

/** One process that runs a Claude chat now. A chat can run in two at once, when it is open twice. */
export type Run = {
  chat: string;
  pid: number;
  /** The processes it runs in, the nearest first. */
  parents: number[];
  /** Since when it waits for something to do, or null while it works or asks you something. */
  idleSince: number | null;
};

/** The chats that run on this computer, by Claude's own ids. A chat keeps its id when you open it again in another terminal. */
export type Runs = {
  all(): Promise<Run[]>;
  /** The chat that a Claude process runs, or null when Claude doesn't say. */
  chatOf(pid: number): Promise<string | null>;
};

export type Host = {
  openTab(url: string): Promise<void>;
  sessions(): Promise<Session[]>;
  /** Brings a terminal to the front. */
  show(terminal: string): Promise<void>;
  /** Opens the agent, in the workspace of the terminal `beside`. It can take work once `isReady` says so. */
  startAgent(start: { role: string; folder: string; title: string; model?: string; beside?: string }): Promise<Agent>;
  /** `waiting` means Claude asks you something first, for example whether you trust the folder. */
  isReady(agent: Agent): Promise<'starting' | 'waiting' | 'ready'>;
  giveWork(agent: Agent, text: string): Promise<void>;
  look(agent: Agent): Promise<AgentState>;
  /** The agent's reply to the last thing it was told, or null while there is none. */
  readAnswer(agent: Agent): Promise<Answer | null>;
  stopAgent(agent: Agent): Promise<void>;
  /** The terminals that are open now, each with the process that runs in it. */
  terminals(): Promise<{ terminal: string; pid: number }[]>;
  /**
   * Hands a message to a main terminal once it is idle, so it never lands in text you are typing. Gives the id of the message.
   * The host also takes a message for a chat that is gone, so only `isRead` says whether it arrived.
   */
  wake(terminal: string, subject: string, body: string): Promise<string>;
  isRead(message: string): Promise<boolean>;
};

export class HostError extends Error {}
/** Only you can change this, so another try would not help. */
export class NotTrusted extends HostError {
  constructor(folder: string) {
    super(`Claude doesn't trust the folder ${folder} yet. Run "claude" there once in a terminal outside Orca and accept the question. Then try again`);
  }
}
/** The host knows the terminal no more, or nothing runs in it. */
export class TerminalClosed extends HostError {}

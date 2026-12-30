import type { Mark } from '../core/parts.ts';

// Only this folder knows which programs run the agents and show the terminals.

/** An agent that lgtm started. `id` is the short one, for "claude attach" and "claude rm". `chat` is Claude's full id of the conversation. */
export type Agent = { id: string; chat: string };

/**
 * `waiting` means the agent needs a person, for example to allow a command. `gone` means its process ended.
 * `resting` means its turn is over and it can still go on by itself, for example because a command that it started still runs. Claude wakes it when the command ends.
 */
export type AgentState = 'working' | 'waiting' | 'resting' | 'idle' | 'gone';

/** An agent on lgtm's own list. `name` is unique for each start. `id` and `chat` are null until Claude has told them. */
export type StartedAgent = { name: string; at: number; id: string | null; chat: string | null };
/** Every agent that lgtm started and that Claude may still have. Only what stands here counts as an agent of lgtm, whatever its name looks like. */
export type StartedAgents = {
  all(): StartedAgent[];
  add(agent: StartedAgent): void;
  learned(name: string, agent: Agent): void;
  drop(name: string): void;
};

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
  /** `agent` means that lgtm started it, in the background. `elsewhere` means outside Orca, and Claude doesn't tell for sure where. */
  where: 'orca' | 'agent' | 'terminal' | 'editor' | 'elsewhere';
  title: string;
  /** Both are empty for a chat in Orca, because Orca tells them. */
  asked: string;
  said: string;
  /** What it does right now. Only an agent of lgtm has it, because Orca tells it for its own chats. */
  doing: string;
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

/** The agents that lgtm starts. They run in Claude's own background service, so they end with no terminal and not with lgtm. */
export type Agents = {
  /** Starts the agent with its work. It throws `NotTrusted` when Claude may not work in the folder yet. */
  startAgent(start: { role: string; folder: string; title: string; text: string; model?: string }): Promise<Agent>;
  look(agent: Agent): Promise<AgentState>;
  /** The whole reply to the last thing the agent was told, or null while there is none. */
  readAnswer(agent: Agent): Promise<string | null>;
  /** What Claude calls the model that answered last, or null when nothing did. */
  readModel(agent: Agent): Promise<string | null>;
  /** Gives it more text in the same conversation. Its model stays the same. */
  tellAgent(agent: Agent, text: string): Promise<void>;
  /** Ends it and takes it off Claude's list. The conversation stays. */
  stopAgent(agent: Agent): Promise<void>;
  /** Does the same with every agent that lgtm started and nothing uses any more, also one whose start was cut off. */
  removeLeftovers(): Promise<void>;
};

/** What Orca does: its list of chats, its terminals, and the messages between them. */
export type Terminals = {
  openTab(url: string): Promise<void>;
  sessions(): Promise<Session[]>;
  /** Brings a terminal to the front. */
  show(terminal: string): Promise<void>;
  /** Shows an agent in a terminal, in the workspace of the terminal `beside`. */
  showAgent(agent: Agent, beside?: string): Promise<void>;
  /** The terminals that are open now, each with the process that runs in it. */
  terminals(): Promise<{ terminal: string; pid: number }[]>;
  /**
   * Hands a message to a main terminal once it is idle, so it never lands in text you are typing. Gives the id of the message.
   * The host also takes a message for a chat that is gone, so only `isRead` says whether it arrived.
   */
  wake(terminal: string, subject: string, body: string): Promise<string>;
  isRead(message: string): Promise<boolean>;
};

export type Host = Terminals & Agents;

/** How you recognise an agent on Claude's list. */
export const agentTitle = (task: number, does: string) => `lgtm ${task} ${does}`;
export const LESSONS_TITLE = 'lgtm lessons';

export class HostError extends Error {}
/** Only you can change this, so another try would not help. */
export class NotTrusted extends HostError {
  constructor(folder: string) {
    super(`Claude doesn't trust the folder ${folder} yet. Run "claude" there once in a terminal outside Orca and accept the question. Then try again`);
  }
}
/** The host knows the terminal no more, or nothing runs in it. */
export class TerminalClosed extends HostError {}

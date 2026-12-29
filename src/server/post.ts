import { isDeepStrictEqual } from 'node:util';
import { isOver, type Words } from '../core/message.ts';
import type { ChatRef, MessageProblem, Task } from '../core/task.ts';
import { type Host, type Run, type Runs, TerminalClosed } from '../host/host.ts';
import type { Store } from '../store/store.ts';

type Options = { store: Store; host: Host; runs: Runs };

/** Where a command came from. `claude` is the process of the chat that ran it, when Claude tells it. */
export type Caller = { terminal: string | null; claude: number | null };

type Computer = { terminals: { terminal: string; pid: number }[]; all: Run[] };
type Found = { terminal: string; run: Run } | { problem: MessageProblem };

/** Looking for a chat asks Orca and Windows for every process, about a second of work. A busy chat can take long, so that is not done each round. */
const LOOK_EVERY_MS = 30_000;
/** Orca hands over a message as soon as a chat is idle, so by then something is in the way. */
const HELD_MS = 60_000;

/** The only sender of messages to your chats. A message stays on its task until the chat has read it, so a new server goes on with it. */
export function createPost({ store, host, runs }: Options) {
  /** When to look again, for the message of that moment. */
  const looks = new Map<number, { message: number; at: number }>();
  let isBusy = false;

  async function lookAround(): Promise<Computer | MessageProblem> {
    const [terminals, all] = await Promise.all([
      host.terminals().catch((error: Error) => void console.error(`Terminals: ${error.message}`)),
      runs.all().catch((error: Error) => void console.error(`Chats: ${error.message}`)),
    ]);
    return !terminals ? 'no orca' : all ? { terminals, all } : 'unsure';
  }

  const terminalOf = ({ terminals }: Computer, { pid, parents }: Run) =>
    [pid, ...parents].map((one) => terminals.find((shell) => shell.pid === one)?.terminal).find((one) => one !== undefined) ?? null;

  /** The chat in a terminal, or null when there is none or more than one. A chat that another one started inside itself does not count. */
  function chatIn(computer: Computer, terminal: string): Run | null {
    const here = computer.all.filter((run) => terminalOf(computer, run) === terminal);
    const outer = here.filter(({ parents }) => !here.some(({ pid }) => parents.includes(pid)));
    return outer.length === 1 ? outer[0]! : null;
  }

  /** Goes by Claude's id of the chat and never by its title or folder, because two chats can share those. */
  function search(computer: Computer, { terminal, chat }: Task): Found {
    if (!chat) {
      const run = chatIn(computer, terminal);
      return run ? { terminal, run } : { problem: 'unsure' };
    }
    const mine = computer.all.filter((run) => run.chat === chat.id);
    if (!mine.length) return { problem: 'closed' };
    const known = mine.find(({ pid }) => pid === chat.pid);
    const placed = mine.flatMap((run) => {
      const at = terminalOf(computer, run);
      return at ? [{ terminal: at, run }] : [];
    });
    if (placed.length === 1) return placed[0]!;
    // Orca also has chats without a terminal of their own. The process that gave the last command is still the right one.
    if (!placed.length) return known ? { terminal, run: known } : { problem: 'unsure' };
    return placed.find(({ run }) => run === known) ?? { problem: 'unsure' };
  }

  /** Finds the chat of a task and saves where it is now. Null when the task moved to another chat meanwhile. */
  async function find(task: Task, around = lookAround()): Promise<Found | null> {
    const computer = await around;
    const found = typeof computer === 'string' ? { problem: computer } : search(computer, task);
    const now = store.task(task.id);
    if (now.terminal !== task.terminal || !isDeepStrictEqual(now.chat, task.chat)) return null;
    if ('run' in found) store.setChat(task.id, found.terminal, { id: found.run.chat, pid: found.run.pid });
    return found;
  }

  async function send(task: Task, { terminal, run }: { terminal: string; run: Run }): Promise<MessageProblem | null> {
    const message = task.message!;
    try {
      const id = await host.wake(terminal, message.subject, message.body);
      store.changeMessage(task.id, message, { sent: { id, pid: run.pid, at: Date.now() }, problem: undefined });
      return null;
    } catch (error) {
      if (error instanceof TerminalClosed) return 'closed';
      console.error(`Task ${task.id}: ${(error as Error).message}`);
      return 'no orca';
    }
  }

  async function deliver(task: Task, around: () => ReturnType<typeof lookAround>): Promise<void> {
    const message = task.message!;
    if (isOver(task, message)) return store.dropMessage(task.id, message);
    const fails = (problem: MessageProblem) => store.changeMessage(task.id, message, { problem });
    if (message.sent) {
      const isRead = await host.isRead(message.sent.id).catch(() => null);
      if (isRead === null) return fails('no orca');
      if (isRead) return store.told(task.id, message);
    }
    const look = looks.get(task.id);
    if (look?.message === message.at && Date.now() < look.at) return;
    const found = await find(task, around());
    if (!found) return;
    looks.set(task.id, { message: message.at, at: Date.now() + LOOK_EVERY_MS });
    if ('problem' in found) return fails(found.problem);
    // In another process it is the same chat, but what waited in the old terminal never gets there.
    if (message.sent?.pid !== found.run.pid) {
      const problem = await send(task, found);
      return problem ? fails(problem) : undefined;
    }
    const { idleSince } = found.run;
    const isHeld = idleSince !== null && Date.now() - Math.max(idleSince, message.sent.at) >= HELD_MS;
    store.changeMessage(task.id, message, { problem: isHeld ? 'held' : undefined });
  }

  return {
    find,

    /** Keeps the message for the next round. It takes the place of an older one. */
    put: (id: number, words: Words) => store.putMessage(id, words),

    /** The chat that a command came from, or null when there is none. */
    async callerOf({ terminal, claude }: Caller): Promise<ChatRef | null> {
      const id = claude === null ? null : await runs.chatOf(claude);
      if (id) return { id, pid: claude! };
      if (!terminal) return null;
      const computer = await lookAround();
      const run = typeof computer === 'string' ? null : chatIn(computer, terminal);
      return run && { id: run.chat, pid: run.pid };
    },

    /** One round over all messages that no chat has read yet. */
    async round(): Promise<void> {
      if (isBusy) return;
      isBusy = true;
      try {
        const waiting = store.openTasks().filter(({ message }) => message && message.readAt === undefined);
        for (const id of looks.keys()) if (!waiting.some((task) => task.id === id)) looks.delete(id);
        let computer: ReturnType<typeof lookAround> | undefined;
        await Promise.all(waiting.map((task) => deliver(task, () => (computer ??= lookAround())).catch((error: Error) => console.error(`Task ${task.id}: ${error.message}`))));
      } finally {
        isBusy = false;
      }
    },
  };
}

export type Post = ReturnType<typeof createPost>;

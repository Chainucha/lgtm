import { isDeepStrictEqual } from 'node:util';
import { isOver, type Words } from '../core/message.ts';
import type { ChatRef, MessageProblem, Task } from '../core/task.ts';
import { type Host, type Run, type Runs, TerminalClosed } from '../host/host.ts';
import type { Store } from '../store/store.ts';

type Options = { store: Store; host: Host; runs: Runs };

/** Where a command came from. `claude` is the process of the chat that ran it, when Claude tells it. */
export type Caller = { terminal: string | null; claude: number | null };

type Computer = { terminals: { terminal: string; pid: number }[]; all: Run[] };
/** `isGone` means that nothing runs any more where the chat was. An older task has no id of its chat, so lgtm then still can't find it again. */
type Found = { terminal: string; run: Run } | { problem: MessageProblem; isGone?: boolean };

/** Looking for a chat asks Orca and Windows for every process, about a second of work. A busy chat can take long, so that is not done each round. */
const LOOK_EVERY_MS = 30_000;
const ORCA_BACK_MS = 10_000;
/** A message can have gone out although sending it failed, so it goes out again less and less often. */
const LONGEST_WAIT_MS = 15 * 60_000;
/** Orca hands over a message as soon as a chat is idle, so by then something is in the way. */
const HELD_MS = 60_000;

/** The only sender of messages to your chats. A message stays on its task until the chat has read it, so a new server goes on with it. */
export function createPost({ store, host, runs }: Options) {
  /**
   * When to look again, for the message of that moment. `doubt` is what the last look said, `isInbox` that only the inbox did not answer,
   * and `failed` how often sending to a process failed, with when it may be tried again.
   */
  type Look = { message: number; at: number; doubt?: MessageProblem; isInbox?: boolean; failed?: { pid: number; tries: number; until: number } };
  const looks = new Map<number, Look>();
  let isBusy = false;

  async function lookAround(): Promise<Computer | MessageProblem> {
    const terminals = await host.terminals().catch((error: Error) => void console.error(`Terminals: ${error.message}`));
    if (!terminals) return 'no orca';
    const all = await runs.all().catch((error: Error) => void console.error(`Chats: ${error.message}`));
    return all ? { terminals, all } : 'unsure';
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
      return run ? { terminal, run } : { problem: 'unsure', isGone: !computer.all.some((one) => terminalOf(computer, one) === terminal) };
    }
    const mine = computer.all.filter((run) => run.chat === chat.id);
    // After "/clear" the same process runs another chat, and only you know whether that one goes on with the task.
    if (!mine.length) return computer.all.some(({ pid }) => pid === chat.pid) ? { problem: 'unsure' } : { problem: 'closed', isGone: true };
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
      store.changeMessage(task.id, message, { sent: { id, terminal, pid: run.pid, at: Date.now() }, problem: undefined });
      return null;
    } catch (error) {
      if (error instanceof TerminalClosed) return 'closed';
      console.error(`Task ${task.id}: ${(error as Error).message}`);
      store.changeMessage(task.id, message, { maybeSent: true, problem: message.problem });
      return 'no orca';
    }
  }

  async function deliver(task: Task, around: () => ReturnType<typeof lookAround>): Promise<void> {
    const message = task.message!;
    if (isOver(task, message)) return store.dropMessage(task.id, message);
    const known = looks.get(task.id);
    const look = known?.message === message.at ? known : undefined;
    const looksAgain = (inMs: number, more: Partial<Look> = {}): void => {
      looks.set(task.id, { message: message.at, at: Date.now() + inMs, ...(look?.failed && { failed: look.failed }), ...more });
    };
    /** One bad moment of Orca must not ring your phone, so a problem counts when the next look says the same. */
    function fails(problem: MessageProblem, more: Partial<Look> = {}, waitMs?: number): void {
      const isSure = message.problem === problem || look?.doubt === problem;
      looksAgain(waitMs ?? (!isSure ? 0 : problem === 'no orca' ? ORCA_BACK_MS : LOOK_EVERY_MS), { doubt: problem, ...more });
      if (isSure) store.changeMessage(task.id, message, { problem });
    }
    let { sent } = message;
    if (sent) {
      const isRead = await host.isRead(sent.id).catch(() => null);
      if (isRead === null) return fails('no orca', { isInbox: true });
      if (isRead) {
        // Orca knows terminals and not chats. When yours ended, the next chat in its terminal takes the message.
        if ((await runs.chatOf(sent.pid)) === task.chat?.id) return store.told(task.id, message);
        sent = undefined;
      } else if (message.problem === 'no orca' && look?.isInbox) return store.changeMessage(task.id, message, { problem: undefined });
    }
    if (look && Date.now() < look.at) return;
    const found = await find(task, around());
    if (!found) return;
    if ('problem' in found) return fails(found.problem);
    const { pid } = found.run;
    // The same chat, but what waited in the old terminal never gets to a new one.
    if (sent?.pid !== pid || sent.terminal !== found.terminal) {
      const failed = look?.failed?.pid === pid ? look.failed : null;
      if (failed && Date.now() < failed.until) return fails('no orca', {}, Math.min(failed.until - Date.now(), LOOK_EVERY_MS));
      const problem = await send(task, found);
      if (!problem) return looksAgain(LOOK_EVERY_MS);
      const tries = failed?.tries ?? 0;
      const waitMs = Math.min(ORCA_BACK_MS * 2 ** tries, LONGEST_WAIT_MS);
      return fails(problem, { failed: { pid, tries: tries + 1, until: Date.now() + waitMs } }, Math.min(waitMs, LOOK_EVERY_MS));
    }
    looksAgain(LOOK_EVERY_MS);
    const { idleSince } = found.run;
    const isHeld = idleSince !== null && Date.now() - Math.max(idleSince, sent.at) >= HELD_MS;
    store.changeMessage(task.id, message, { problem: isHeld ? 'held' : undefined });
  }

  return {
    find,

    /** Keeps the message for the next round. It takes the place of an older one. */
    put: (id: number, words: Words) => store.putMessage(id, words),

    /** The chat that a command came from, or null when there is none. For a chat that another one started inside itself it is the outer one. */
    async callerOf({ terminal, claude }: Caller, known?: ChatRef): Promise<ChatRef | null> {
      const id = claude === null ? null : await runs.chatOf(claude);
      const caller = id ? { id, pid: claude! } : null;
      // Nothing to find out, and that saves a second for nearly every command.
      if ((caller && caller.id === known?.id) || !terminal) return caller;
      const computer = await lookAround();
      const run = typeof computer === 'string' ? null : chatIn(computer, terminal);
      return run ? { id: run.chat, pid: run.pid } : caller;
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

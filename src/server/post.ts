import { isOver, wakeText, type Words } from '../core/message.ts';
import type { ChatRef, Message, MessageProblem, Task } from '../core/task.ts';
import type { Runs } from '../host/host.ts';
import type { Store } from '../store/store.ts';

type Options = { store: Store; runs: Runs };

/** Where a command came from. `claude` is the process of the chat that ran it, and `terminal` is Orca's name of its terminal. */
export type Caller = { terminal: string | null; claude: number | null };

/** One hook of Claude that waits for a message. It keeps its `id` when it asks again. `claude` is the process whose hook it is. */
export type Listener = { id: string; chat: string; claude: number; terminal: string | null };
type Waiting = Listener & { since: number; wrongSince?: number; end: (text: string | null) => void };

/** Asking Windows for every process takes about half a second of work, so that is not done each round. */
const LOOK_EVERY_MS = 30_000;
/** A chat that is idle this long did not act on its message, or does not listen. */
const PATIENCE_MS = 60_000;
/** A message that a chat took and did not read goes out once more after this. You may be typing to it. */
const AGAIN_MS = 5 * 60_000;
const MOST_TIMES = 2;
/** Claude writes down which chat a process runs a moment after it changes. */
const WRONG_MS = 10_000;

const chatRef = ({ chat, claude, terminal }: Listener): ChatRef => ({ id: chat, pid: claude, ...(terminal && { terminal }) });

const isSameWindow = (a: ChatRef | undefined, b: ChatRef) => a?.id === b.id && a.pid === b.pid;

/** The only sender of messages to your chats. A message stays on its task until the chat has read it, so a new server goes on with it. */
export function createPost({ store, runs }: Options) {
  const startedAt = Date.now();
  /** By Claude process, because one process runs one chat at a time. */
  const waiting = new Map<number, Waiting>();
  /** When to look again why the message of that moment did not arrive, and what the last look said. */
  const looks = new Map<number, { message: number; at: number; doubt?: MessageProblem | undefined }>();
  let isBusy = false;

  const tasksOf = (chat: string) => store.openTasks().filter((task) => task.chat?.id === chat);
  /** Whether a process runs a chat, going by Claude's file. */
  async function runsIn(claude: number, chat: string): Promise<'yes' | 'gone' | 'unknown'> {
    const now = await runs.chatOf(claude);
    return now === undefined ? 'unknown' : now === chat ? 'yes' : 'gone';
  }
  /** Whether another window may take over what this one has. Only when that is sure. Else the next round looks again. */
  async function hasLeft({ id, pid }: ChatRef): Promise<boolean> {
    if ((await runsIn(pid, id)) === 'gone') return true;
    return !(await runs.isClaude(pid).catch((error: Error) => (console.error(`Chats: ${error.message}`), true)));
  }

  /**
   * The process that gave the last command. While it runs the chat, no other window gets the message, also when it does not listen now.
   * Or two windows would do the same work in one folder.
   */
  async function listenerOf(chat: ChatRef): Promise<Waiting | undefined> {
    const known = waiting.get(chat.pid);
    if (known?.chat === chat.id) return known;
    const other = [...waiting.values()].findLast((one) => one.chat === chat.id);
    return other && (await hasLeft(chat)) ? other : undefined;
  }

  /** How often this process would have got the message then, or null when it may not have it now. */
  async function nextTime({ taken }: Message, listener: Waiting): Promise<number | null> {
    if (!taken) return 1;
    // The one that took it asks once more, so the answer never got there.
    if (taken.by === listener.id) return taken.times;
    // What a closed chat took is lost.
    if (taken.pid !== listener.claude && (await hasLeft({ id: listener.chat, pid: taken.pid }))) return 1;
    return taken.times < MOST_TIMES && Date.now() - Math.max(taken.at, listener.since) >= AGAIN_MS ? taken.times + 1 : null;
  }

  /** Hands the message of a task to the listener of its chat. False when nobody can have it now. */
  async function tell({ id, chat, message }: Task): Promise<boolean> {
    const listener = chat && (await listenerOf(chat));
    if (!message || message.readAt !== undefined || !listener) return false;
    const times = await nextTime(message, listener);
    // After "/clear" the process runs another chat, and the message is not for that one.
    if (times === null || (await runsIn(listener.claude, listener.chat)) !== 'yes') return false;
    // From here on nothing waits, so no other round can hand over the same message.
    const now = store.task(id);
    const isSame = now.message?.at === message.at && now.message.taken?.at === message.taken?.at && now.message.readAt === undefined;
    if (!isSame || isOver(now, message) || !isSameWindow(now.chat, chat) || waiting.get(listener.claude) !== listener) return false;
    // Saved first. When lgtm stops before the answer goes out, the listener asks again and is known.
    store.changeMessage(id, message, { taken: { by: listener.id, pid: listener.claude, at: Date.now(), times }, problem: times > 1 ? message.problem : undefined });
    store.setChat(id, chatRef(listener));
    listener.end(wakeText(now, message));
    return true;
  }

  async function whyNot({ chat, message }: Task): Promise<MessageProblem | undefined> {
    if (!chat) return 'unsure';
    const all = await runs.all().catch((error: Error) => void console.error(`Chats: ${error.message}`));
    if (!all) return 'unsure';
    const mine = all.filter((run) => run.chat === chat.id);
    const own = mine.find((run) => run.pid === chat.pid);
    // A window whose file can't be read just now is missing in the list, and that does not mean that it is closed.
    if (!own && (await runs.chatOf(chat.pid)) === undefined) return 'unsure';
    if (!mine.length) return all.some(({ pid }) => pid === chat.pid) ? 'unsure' : 'closed';
    const { idleSince, pid } = own ?? mine[0]!;
    const { at, taken, problem } = message!;
    // The second time, the problem stays until the chat reads the message, so the card does not flip.
    if (idleSince === null || Date.now() - Math.max(idleSince, at, taken?.at ?? 0, startedAt) < PATIENCE_MS) return taken && taken.times > 1 ? problem : undefined;
    return taken?.pid === pid ? 'held' : 'not listening';
  }

  async function deliver(task: Task): Promise<void> {
    const message = task.message!;
    if (isOver(task, message)) return store.dropMessage(task.id, message);
    if (await tell(task)) return void looks.delete(task.id);
    const known = looks.get(task.id);
    const look = known?.message === message.at ? known : undefined;
    if (look && Date.now() < look.at) return;
    const problem = await whyNot(task);
    // One bad moment must not ring your phone, so a problem counts when the next look says the same.
    const isSure = !problem || message.problem === problem || look?.doubt === problem;
    looks.set(task.id, { message: message.at, at: Date.now() + (isSure ? LOOK_EVERY_MS : 0), doubt: problem });
    if (isSure && store.task(task.id).message?.taken?.at === message.taken?.at) store.changeMessage(task.id, message, { problem });
  }

  /** Lets go of every listener that waits for nothing any more. */
  async function tidy(): Promise<void> {
    await Promise.all([...waiting.values()].map(async (one) => {
      if (!tasksOf(one.chat).length) return one.end(null);
      const now = await runsIn(one.claude, one.chat);
      if (now === 'yes') delete one.wrongSince;
      if (now !== 'gone') return;
      one.wrongSince ??= Date.now();
      if (Date.now() - one.wrongSince >= WRONG_MS) one.end(null);
    }));
  }

  return {
    /** Keeps the message for the next round. It takes the place of an older one. */
    put: (id: number, words: Words) => store.putMessage(id, words),

    /** Waits for the next message of a chat, and gives null when there is nothing to wait for. `signal` tells that the listener is gone. */
    async listen(listener: Listener, signal: AbortSignal): Promise<string | null> {
      const { chat, claude } = listener;
      // Also when they are of two chats. After "/clear" the older one waits for a chat that this process no longer runs.
      waiting.get(claude)?.end(null);
      const tasks = tasksOf(chat);
      if (!tasks.length || signal.aborted) return null;
      const heard = new Promise<string | null>((resolve) => {
        const one: Waiting = {
          ...listener,
          since: Date.now(),
          end(text) {
            if (waiting.get(claude) === one) waiting.delete(claude);
            resolve(text);
          },
        };
        waiting.set(claude, one);
        signal.addEventListener('abort', () => one.end(null), { once: true });
      });
      for (const { id } of tasks) {
        const known = store.task(id).chat!;
        const isFree = known.pid === claude || (await hasLeft(known));
        // That can take a second, and a command can have moved the task meanwhile.
        if (isFree && isSameWindow(store.task(id).chat, known)) store.setChat(id, chatRef(listener));
        await tell(store.task(id));
      }
      return heard;
    },

    /** The chat that a command came from, or null when there is none. For a chat that another one started inside itself it is the outer one. */
    async callerOf({ terminal, claude }: Caller, known?: ChatRef): Promise<ChatRef | null> {
      // Also when Claude's file can't be read just now. A command waits for no next round, and without a chat it moves no task.
      const id = claude === null ? null : await runs.chatOf(claude);
      if (!id || claude === null) return null;
      const refer = (chat: string, pid: number): ChatRef => ({ id: chat, pid, ...(terminal && { terminal }) });
      // Nothing to find out, and that saves a second for nearly every command.
      if (id === known?.id) return refer(id, claude);
      const all = await runs.all().catch(() => []);
      const outer = all.find(({ pid }) => pid === claude)?.parents.findLast((parent) => all.some(({ pid }) => pid === parent));
      return outer === undefined ? refer(id, claude) : refer(all.find(({ pid }) => pid === outer)!.chat, outer);
    },

    /** One round over all messages that no chat has read yet. */
    async round(): Promise<void> {
      if (isBusy) return;
      isBusy = true;
      try {
        await tidy();
        const unread = store.openTasks().filter(({ message }) => message && message.readAt === undefined);
        for (const id of looks.keys()) if (!unread.some((task) => task.id === id)) looks.delete(id);
        await Promise.all(unread.map((task) => deliver(task).catch((error: Error) => console.error(`Task ${task.id}: ${error.message}`))));
      } finally {
        isBusy = false;
      }
    },
  };
}

export type Post = ReturnType<typeof createPost>;

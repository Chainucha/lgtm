import { isOpen } from '../core/task.ts';
import { limitFor } from '../core/tokens.ts';
import { type OverLimit, weigh } from '../core/weigh.ts';
import { filesOfChat, readSaid } from '../host/usage.ts';
import type { Store } from '../store/store.ts';
import type { TokenRow } from '../store/tokens.ts';

/** Claude writes the last lines of a chat a moment after its step ended, and then nothing more comes. */
export const SETTLED_MS = 60_000;
/** A file that can't be read now may be readable soon, but not for ever. */
const GIVE_UP_MS = 24 * 3_600_000;

type Options = {
  store: Store;
  /** The folders where Claude keeps its files. */
  folders: () => string[];
  /** The limit in Settings for each task, in weighted tokens. */
  limit: () => number | undefined;
};

/** What the page shows. `used` and `limit` are weighted tokens, and `missing` means that the task used more than what is counted here. */
export type TokensView = { used: number; limit: number | null; missing: boolean; rows: (TokenRow & { used: number })[] };

export type TokenCounter = ReturnType<typeof createTokens>;

/** Counts what each task uses, from the transcripts of its chats. The page never waits for a file, because everything it shows is in the store. */
export function createTokens({ store, folders, limit }: Options) {
  let busy = false;

  async function read(chat: string): Promise<void> {
    const began = Date.now();
    const spans = store.tokens.open().filter((span) => span.chat === chat);
    const since = Math.min(...spans.map(({ who, from }) => (who === 'you' ? from : 0)));
    let unread = false;
    let isCut = false;
    const cannot = (error: Error) => {
      unread = true;
      console.error(`Tokens: ${error.message}`);
    };
    for (const file of await filesOfChat(chat, folders()).catch((error: Error) => (cannot(error), []))) {
      try {
        for await (const piece of readSaid(file, store.tokens.readTo(file), since)) {
          store.tokens.add(chat, file, piece);
          isCut ||= piece.isCut;
        }
      } catch (error) {
        cannot(error as Error);
      }
    }
    store.tokens.looked(chat, { unread, isCut, settled: ({ to, missing }) => to !== null && began - to >= (missing ? GIVE_UP_MS : SETTLED_MS) });
  }

  const limitOf = (task: Parameters<typeof limitFor>[0]): number | null => limitFor(task, limit());

  function of(id: number): TokensView | null {
    const count = store.tokens.of(id);
    if (!count) return null;
    const rows = count.rows.map((row) => ({ ...row, used: weigh(row.model, row) })).filter(({ used }) => used > 0);
    const used = Math.round(rows.reduce((sum, row) => sum + row.used, 0));
    const task = store.task(id);
    // A task that ended has nothing left to stop.
    return used || count.missing ? { used, limit: isOpen(task) ? limitOf(task) : null, missing: count.missing, rows } : null;
  }

  return {
    of,
    limitOf,

    /** Reads what is new in the chats that work for a task, or did until a moment ago. */
    async round(): Promise<void> {
      if (busy) return;
      busy = true;
      try {
        for (const chat of new Set(store.tokens.open().map((span) => span.chat))) await read(chat);
      } finally {
        busy = false;
      }
    },

    /** Looks at the newest numbers before a step starts. Null when it may start, also when a transcript can't be read. Only a loop on auto stops then, because there nobody looks and the limit is what ends it. */
    async over(id: number): Promise<OverLimit | null> {
      const task = store.task(id);
      const most = limitOf(task);
      if (most === null || task.oneMoreStep) return null;
      for (const chat of new Set(store.tokens.open().filter((span) => span.task === id).map((span) => span.chat))) await read(chat);
      const used = of(id)?.used ?? 0;
      if (used > most) return { used, limit: most };
      return task.loop.rounds === 'auto' && store.tokens.isBlind(id) ? { used, limit: most, uncounted: true } : null;
    },
  };
}

import { setImmediate } from 'node:timers/promises';
import { type Chosen, type Statistics, statisticsOf, type UsedRow } from '../core/statistics.ts';
import type { Store } from '../store/store.ts';

export type StatisticsReader = ReturnType<typeof createStatistics>;

/** The page Statistics. Every answer comes from the history as it is now. */
export function createStatistics({ store }: { store: Store }) {
  /** What tasks used that ended and whose chats lgtm read to the end. That changes only when you remove a task, because others can share its messages. */
  const used = new Map<number, UsedRow[]>();
  let gone = 0;
  let counting: Promise<void> | null = null;

  function forgetOld(): void {
    const now = store.statistics.gone();
    if (now !== gone) used.clear();
    gone = now;
  }
  function usedBy(task: number): UsedRow[] {
    const rows = used.get(task) ?? store.tokens.of(task)?.rows ?? [];
    used.set(task, rows);
    return rows;
  }
  async function countAll(): Promise<void> {
    forgetOld();
    for (const [task, isWhole] of store.statistics.tokensRead()) {
      if (!isWhole || used.has(task)) continue;
      usedBy(task);
      // All tasks together take long after a start, and the rest of lgtm must not wait for that.
      await setImmediate();
    }
  }
  /** Counts what it has not counted yet. lgtm also does this while nobody looks, so that the page does not wait for it. */
  const count = (): Promise<void> => (counting ??= countAll().finally(() => (counting = null)));

  return {
    count,

    async read(chosen: Chosen, now = Date.now()): Promise<Statistics> {
      await count();
      forgetOld();
      const ended = store.statistics.ended().map(({ isWhole, ...task }) => ({ ...task, ...(isWhole !== undefined && { used: isWhole ? usedBy(task.id) : null }) }));
      return statisticsOf({ ended, open: store.openTasks(), gone }, chosen, now);
    },
  };
}

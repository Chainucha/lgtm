import { setImmediate } from 'node:timers/promises';
import { type Chosen, doneBy, type Ended, type Statistics, statisticsOf, type UsedRow } from '../core/statistics.ts';
import type { EndedTask } from '../store/statistics.ts';
import type { Store } from '../store/store.ts';

export type StatisticsReader = ReturnType<typeof createStatistics>;

/** The page Statistics. Every answer comes from the history as it is now. */
export function createStatistics({ store }: { store: Store }) {
  /** What the tasks did, because reading all lines of all tasks takes longer than a page may wait. */
  const known = new Map<number, Pick<EndedTask, 'body' | 'lastLine'> & { task: Omit<Ended, 'used'> }>();
  /** What tasks used whose chats lgtm read to the end. That changes only when you remove a task, because others can share its messages. */
  const used = new Map<number, UsedRow[]>();
  let gone = 0;
  let counting: Promise<void> | null = null;

  function forgetOld(): void {
    const now = store.statistics.gone();
    if (now !== gone) {
      known.clear();
      used.clear();
    }
    gone = now;
  }
  const isKnown = ({ id, body, lastLine }: EndedTask) => known.get(id)?.lastLine === lastLine && known.get(id)?.body === body;
  function doneOf(one: EndedTask): Omit<Ended, 'used'> {
    if (isKnown(one)) return known.get(one.id)!.task;
    const { task: { id, project, title, loop, rounds, step, state, contest, testedCommit }, history } = store.statistics.read(one);
    const task = { id, project, title, loop, state, contest, testedCommit, done: doneBy({ loop, rounds, step, state }, history) };
    known.set(id, { body: one.body, lastLine: one.lastLine, task });
    return task;
  }
  function usedBy({ id, isWhole }: EndedTask): Pick<Ended, 'used'> {
    if (isWhole === null) return {};
    if (!isWhole) return { used: null };
    const rows = used.get(id) ?? store.tokens.of(id)?.rows ?? [];
    used.set(id, rows);
    return { used: rows };
  }
  async function countAll(): Promise<void> {
    forgetOld();
    for (const one of store.statistics.ended()) {
      if (isKnown(one) && (!one.isWhole || used.has(one.id))) continue;
      doneOf(one);
      usedBy(one);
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
      const ended = store.statistics.ended().map((one) => ({ ...doneOf(one), ...usedBy(one) }));
      return statisticsOf({ ended, open: store.openTasks(), gone }, chosen, now);
    },
  };
}

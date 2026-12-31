import { stepOf, type Task, type Watch } from './task.ts';

/** A chat that stopped is left alone this long, because you may be about to type. After a reminder it gets the same time again. */
const PATIENCE_MS = 5 * 60_000;

/** What can be seen of the chat in your terminal. `limit` means its last words were about the usage limit. */
export type Look = { state: 'busy' | 'closed' } | { state: 'quiet'; since: number; limit: boolean };

function whyStopped(task: Task, look: Look): string {
  const { name } = stepOf(task);
  if (look.state === 'closed') return `Your terminal was closed before ${name} was finished. Open Claude in the project and tell it to go on with lgtm task ${task.id}`;
  return look.state === 'quiet' && look.limit ? `Your terminal reached its usage limit before ${name} was finished` : `Your terminal stopped before ${name} was finished`;
}

/** Counts how long your terminal has done nothing at a step that is its turn. */
export function watchNext(task: Task, look: Look, at: number): Watch {
  const pid = task.chat?.pid;
  const last = task.state.kind === 'running' ? task.state.watch : undefined;
  // When the chat was opened again it all begins again, because a reminder in the old process never got there.
  const { stopped: _, ...old }: Watch = last && last.pid === pid ? last : { ...(pid !== undefined && { pid }), from: at };
  // It waits for you on purpose.
  if (task.question !== undefined) return { ...old, from: null };
  const watch = { ...old, from: old.from ?? at };
  const isQuiet = look.state === 'closed' || (look.state === 'quiet' && at - Math.max(look.since, watch.from) >= PATIENCE_MS);
  if (!isQuiet) return watch;
  if (watch.remindedAt === undefined) return { ...watch, remindedAt: at };
  return at - watch.remindedAt >= PATIENCE_MS ? { ...watch, stopped: whyStopped(task, look) } : watch;
}

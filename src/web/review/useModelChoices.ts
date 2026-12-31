import { useEffect, useSyncExternalStore } from 'react';
import { ask, messageOf, post } from '../api.ts';

/** What you chose for a step and lgtm did not save yet. Null takes your choice back. With a `problem` lgtm could not save it. */
export type Chosen = { model: string | null; problem?: string };
export type ModelChoices = { of: (step: string) => Chosen | undefined; choose: (step: string, model: string | null) => void };

type Queue = { chosen: ReadonlyMap<string, Chosen>; waiting: Map<string, Chosen>; isSaving: boolean; saved: Set<Chosen>; reload: (() => Promise<void>) | null };

/** By task. They live as long as the window, so a choice also gets saved, or says why not, when you go to another page of lgtm meanwhile. */
const queues = new Map<number, Queue>();
const listeners = new Set<() => void>();
/** A request that leaves while the window closes can overtake the one before it. By these numbers lgtm knows which is newer. */
const WINDOW = Math.random().toString(36).slice(2);
let sent = 0;

function queueOf(task: number): Queue {
  const found = queues.get(task) ?? { chosen: new Map(), waiting: new Map(), isSaving: false, saved: new Set<Chosen>(), reload: null };
  queues.set(task, found);
  return found;
}

function show(queue: Queue, chosen: ReadonlyMap<string, Chosen>): void {
  queue.chosen = chosen;
  for (const listener of listeners) listener();
}

async function save(task: number, step: string, one: Chosen): Promise<void> {
  const queue = queueOf(task);
  queue.waiting.delete(step);
  const signal = AbortSignal.timeout(10_000);
  try {
    // With `keepalive` it still arrives when you close the window. Without an answer it gives up, because the next choice waits for it.
    await ask(`/api/tasks/${task}/model`, { ...post({ step, model: one.model, order: { window: WINDOW, number: ++sent } }), keepalive: true, signal });
    queue.saved.add(one);
  } catch (error) {
    const problem = signal.aborted ? 'lgtm did not answer in time. Choose it again.' : messageOf(error);
    if (queue.chosen.get(step) === one) show(queue, new Map(queue.chosen).set(step, { ...one, problem }));
  }
}

/** The page has what is saved by now, except for what you chose while it loaded. */
async function showSaved(task: number): Promise<void> {
  const queue = queueOf(task);
  const saved = [...queue.saved];
  await queue.reload?.();
  show(queue, new Map([...queue.chosen].filter(([, one]) => !saved.includes(one))));
  for (const one of saved) queue.saved.delete(one);
}

/** Saves one after the other, so the newest choice for each step wins, also when you choose faster than lgtm answers. */
async function choose(task: number, step: string, model: string | null): Promise<void> {
  const queue = queueOf(task);
  const mine: Chosen = { model };
  queue.waiting.set(step, mine);
  show(queue, new Map(queue.chosen).set(step, mine));
  if (queue.isSaving) return;
  queue.isSaving = true;
  // A choice that you make meanwhile comes in at the end.
  for (const [id, one] of queue.waiting) await save(task, id, one);
  queue.isSaving = false;
  await showSaved(task);
}

function listen(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** The browser can bring the same page back later, so it also has to show what lgtm has by then. */
const leave = () => queues.forEach(({ waiting }, task) => {
  if (waiting.size) void Promise.all([...waiting].map(([step, one]) => save(task, step, one))).then(() => showSaved(task));
});

/** Your choices for one task. They never wait for the page to load, and no other button waits for them. */
export function useModelChoices(task: number, reload: () => Promise<void>): ModelChoices {
  const chosen = useSyncExternalStore(listen, () => queueOf(task).chosen);
  useEffect(() => {
    const queue = queueOf(task);
    queue.reload = reload;
    return () => {
      if (queue.reload === reload) queue.reload = null;
    };
  }, [task, reload]);
  useEffect(() => {
    // The same function counts once, however many pages add it. It stays, because choices can wait after the page of the task is gone.
    window.addEventListener('pagehide', leave);
  }, []);
  return { of: (step) => chosen.get(step), choose: (step, model) => void choose(task, step, model) };
}

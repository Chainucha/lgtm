import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type { Problem } from '../core/loop.ts';
import type { Picture } from '../server/pictures.ts';
import type { ContestReview, Review, Shown, TaskLine } from '../server/review.ts';
import type { SessionLine, SessionList } from '../server/sessions.ts';

export type { ContestReview, Picture, Review, SessionLine, Shown, TaskLine };

const TASKS_EVERY_MS = 3_000;
const SESSIONS_EVERY_MS = 6_000;
// The tab title says how much needs you, so the page keeps looking in the background, only less often.
const HIDDEN_EVERY_MS = 30_000;

/** This is the computer that lgtm runs on. Elsewhere a terminal or a local address opens nothing you can see. */
export const isHere = () => /(^|\.)localhost$/.test(globalThis.location?.hostname ?? 'localhost');

/** lgtm itself does not answer, so nothing can be sent. */
export class Offline extends Error {
  constructor() {
    super(`${isHere() ? 'lgtm is not running. Start it with "lgtm restart" in a terminal.' : 'Your computer does not answer. Is it on, and is Tailscale on here?'} This page connects again by itself.`);
  }
}

export async function ask(path: string, options?: RequestInit): Promise<Response> {
  let answer: Response;
  try {
    answer = await fetch(path, options);
  } catch {
    throw new Offline();
  }
  if (!answer.ok) throw answer.status === 409 ? new OutOfDate(await answer.text()) : new Error(await answer.text());
  return answer;
}

/** Someone changed the same thing meanwhile. */
export class OutOfDate extends Error {}

export const post = (body: unknown = {}): RequestInit => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export async function send(method: 'POST' | 'PUT' | 'DELETE', path: string, body: unknown = {}): Promise<void> {
  await ask(path, { method, headers: { 'content-type': 'application/json' }, ...(method !== 'DELETE' && { body: JSON.stringify(body) }) });
}

/** Broken rules come as a list. Null when the answer is plain text. */
export function problemsIn(text: string): Problem[] | null {
  try {
    return (JSON.parse(text) as { problems?: Problem[] }).problems ?? null;
  } catch {
    return null;
  }
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** True while lgtm does not answer. Buttons that send something do nothing then. */
export const OfflineContext = createContext(false);
export const useOffline = () => useContext(OfflineContext);

export type Loaded<T> = { value: T | null; problem: Error | null; at: number };

/** Loads something again and again. The same answer keeps the same object. */
export function useRepeated<T>(path: string, everyMs: number): Loaded<T> & { load: () => Promise<void> } {
  const [loaded, setLoaded] = useState<Loaded<T>>({ value: null, problem: null, at: 0 });
  const now = useRef(async () => {});
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    const look = now.current = async () => {
      clearTimeout(timer);
      try {
        const value = (await (await ask(path)).json()) as T;
        if (!gone) setLoaded((last) => (!last.problem && JSON.stringify(last.value) === JSON.stringify(value) ? { ...last, at: Date.now() } : { value, problem: null, at: Date.now() }));
      } catch (error) {
        if (!gone) setLoaded((last) => (last.problem ? last : { ...last, problem: error as Error }));
      }
      clearTimeout(timer);
      if (!gone) timer = setTimeout(look, document.visibilityState === 'visible' ? everyMs : HIDDEN_EVERY_MS);
    };
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      void look();
    };
    void look();
    document.addEventListener('visibilitychange', back);
    return () => {
      gone = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', back);
    };
  }, [path, everyMs]);
  return { ...loaded, load: useCallback(() => now.current(), []) };
}

export const useTasks = () => useRepeated<TaskLine[]>('/api/tasks', TASKS_EVERY_MS);
/** `at` is when Orca last answered, or 0 when it never did. Chats outside Orca are in the list either way. */
export function useSessions(): Loaded<SessionLine[]> & { outsideRead: boolean } {
  const { value, problem, at } = useRepeated<SessionList>('/api/sessions', SESSIONS_EVERY_MS);
  const orca = value?.orcaProblem;
  return { value: value?.sessions ?? null, problem: problem ?? (orca ? new Error(orca.why) : null), at: orca ? (orca.seenAt ?? 0) : at, outsideRead: value?.outsideRead ?? true };
}

/** One task with its proof. It loads again when the task changes, when you come back, and when lgtm is back. */
export function useReview(id: number, changedAt: number | undefined) {
  const { value: review, ...rest } = useChanging<Review>(`/api/tasks/${id}`, changedAt);
  return { review, ...rest };
}

/** All attempts of a contest at once. `changedAt` changes when one of them does. */
export const useContest = (id: number, changedAt: string | undefined) => useChanging<ContestReview>(`/api/contests/${id}`, changedAt);

function useChanging<T>(path: string, changedAt: unknown) {
  const offline = useOffline();
  const [value, setValue] = useState<T | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const asked = useRef(0);
  const shown = useRef(0);
  const load = useCallback(async () => {
    const at = ++asked.current;
    try {
      const now = (await (await ask(path)).json()) as T;
      // An answer to an earlier question can come last, and it would bring back what you just changed.
      if (at < shown.current) return;
      shown.current = at;
      setValue(now);
      setProblem(null);
    } catch (error) {
      if (!(error instanceof Offline) && at > shown.current) setProblem(messageOf(error));
    }
  }, [path]);
  useEffect(() => void (offline || load()), [load, changedAt, offline]);
  useEffect(() => {
    const back = () => document.visibilityState === 'visible' && void load();
    window.addEventListener('focus', back);
    return () => window.removeEventListener('focus', back);
  }, [load]);
  return { value, problem, load };
}

export function readKept<T>(key: string, first: T): T {
  const kept = localStorage.getItem(`lgtm.${key}`);
  return kept === null ? first : (JSON.parse(kept) as T);
}

/** Another part of the page can show the same choice, so it hears about the change. */
export function keep(key: string, value: unknown): void {
  localStorage.setItem(`lgtm.${key}`, JSON.stringify(value));
  window.dispatchEvent(new Event('lgtm-kept'));
}

/** Keeps a small choice of this browser, such as the layout or what you looked at. With `everyTab` a change in another tab shows here at once. */
export function useKept<T>(key: string, first: T, { everyTab = false } = {}): [T, (value: T) => void] {
  const start = useRef(first);
  start.current = first;
  const read = useCallback(() => readKept(key, start.current), [key]);
  const [value, setValue] = useState(read);
  useEffect(() => {
    const load = () => setValue(read());
    load();
    const fromOther = (event: StorageEvent) => {
      if (everyTab && (event.key === null || event.key === `lgtm.${key}`)) load();
    };
    window.addEventListener('lgtm-kept', load);
    window.addEventListener('storage', fromOther);
    return () => {
      window.removeEventListener('lgtm-kept', load);
      window.removeEventListener('storage', fromOther);
    };
  }, [read, key, everyTab]);
  return [
    value,
    (next) => {
      setValue(next);
      keep(key, next);
    },
  ];
}

/** True for a moment longer than nothing: a short wait shows no loading sign. */
export function useSlow(waiting: boolean): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return setSlow(false);
    const timer = setTimeout(() => setSlow(true), 300);
    return () => clearTimeout(timer);
  }, [waiting]);
  return slow;
}

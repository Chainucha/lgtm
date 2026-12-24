import { useCallback, useEffect, useState } from 'react';
import type { Review, TaskLine } from '../server/review.ts';

export type { Review, TaskLine };

const LOOK_AGAIN_MS = 3_000;

async function ask(path: string, options?: RequestInit): Promise<Response> {
  let answer: Response;
  try {
    answer = await fetch(path, options);
  } catch {
    throw new Error('lgtm is not running. Start it with "npm start" in the lgtm folder.');
  }
  if (!answer.ok) throw new Error(await answer.text());
  return answer;
}

export async function send(method: 'POST' | 'DELETE', path: string, body: unknown = {}): Promise<void> {
  await ask(path, { method, headers: { 'content-type': 'application/json' }, ...(method === 'POST' && { body: JSON.stringify(body) }) });
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The tasks, looked up again every few seconds. */
export function useTasks() {
  const [tasks, setTasks] = useState<TaskLine[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let gone = false;
    const look = async () => {
      try {
        const next = (await (await ask('/api/tasks')).json()) as TaskLine[];
        if (gone) return;
        setTasks((last) => (JSON.stringify(last) === JSON.stringify(next) ? last : next));
        setProblem(null);
      } catch (error) {
        if (!gone) setProblem(messageOf(error));
      }
      if (!gone) timer = setTimeout(look, LOOK_AGAIN_MS);
    };
    void look();
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, []);
  return { tasks, problem };
}

/** One task with its proof. It loads again when the task changes and when you come back to the page. */
export function useReview(id: number, changedAt: number | undefined) {
  const [review, setReview] = useState<Review | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setReview((await (await ask(`/api/tasks/${id}`)).json()) as Review);
      setProblem(null);
    } catch (error) {
      setProblem(messageOf(error));
    }
  }, [id]);
  useEffect(() => void load(), [load, changedAt]);
  useEffect(() => {
    const back = () => document.visibilityState === 'visible' && void load();
    window.addEventListener('focus', back);
    return () => window.removeEventListener('focus', back);
  }, [load]);
  return { review, problem, load };
}

/** Keeps a small choice of this browser, such as the layout or what you looked at. */
export function useKept<T>(key: string, first: T): [T, (value: T) => void] {
  const read = useCallback((): T => {
    const kept = localStorage.getItem(`lgtm.${key}`);
    return kept === null ? first : (JSON.parse(kept) as T);
  }, [key]);
  const [value, setValue] = useState(read);
  useEffect(() => setValue(read()), [read]);
  return [
    value,
    (next) => {
      localStorage.setItem(`lgtm.${key}`, JSON.stringify(next));
      setValue(next);
    },
  ];
}

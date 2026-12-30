import { useEffect, useRef, useState } from 'react';
import { ask, messageOf, post } from '../api.ts';

/** What you chose for a step and lgtm did not save yet. Null takes your choice back. With a `problem` lgtm could not save it. */
export type Chosen = { model: string | null; problem?: string };
export type ModelChoices = { of: (step: string) => Chosen | undefined; choose: (step: string, model: string | null) => void };

/**
 * Saves your choices one after the other, so the newest one for each step wins, also when you choose faster than lgtm answers.
 * It never waits for the page to load, and no other button waits for it.
 */
export function useModelChoices(task: number, reload: () => Promise<void>): ModelChoices {
  const [chosen, setChosen] = useState<ReadonlyMap<string, Chosen>>(new Map());
  const waiting = useRef(new Map<string, Chosen>());
  const isSaving = useRef(false);

  /** True when lgtm has it. */
  async function save(step: string, one: Chosen): Promise<boolean> {
    waiting.current.delete(step);
    try {
      // With `keepalive` it still arrives when you close the page.
      await ask(`/api/tasks/${task}/model`, { ...post({ step, model: one.model }), keepalive: true });
      return true;
    } catch (error) {
      setChosen((last) => (last.get(step) === one ? new Map(last).set(step, { ...one, problem: messageOf(error) }) : last));
      return false;
    }
  }

  async function choose(step: string, model: string | null): Promise<void> {
    const mine: Chosen = { model };
    setChosen((last) => new Map(last).set(step, mine));
    waiting.current.set(step, mine);
    if (isSaving.current) return;
    isSaving.current = true;
    const saved = new Set<Chosen>();
    // A choice that you make meanwhile comes in at the end.
    for (const [id, one] of waiting.current) if (await save(id, one)) saved.add(one);
    isSaving.current = false;
    await reload();
    // The page has what is saved by now, except for what you chose while it loaded.
    setChosen((last) => new Map([...last].filter(([, one]) => !saved.has(one))));
  }

  const flush = useRef(() => {});
  flush.current = () => waiting.current.forEach((one, step) => void save(step, one));
  useEffect(() => {
    const leave = () => flush.current();
    window.addEventListener('pagehide', leave);
    return () => window.removeEventListener('pagehide', leave);
  }, []);

  return { of: (step) => chosen.get(step), choose: (step, model) => void choose(step, model) };
}

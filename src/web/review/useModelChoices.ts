import { useRef, useState } from 'react';
import { ask, messageOf, post } from '../api.ts';
import type { Sending } from './useSending.ts';

/** What you chose for a step and lgtm did not save yet. Null takes your choice back. With a `problem` lgtm could not save it. */
export type Chosen = { model: string | null; problem?: string };
export type ModelChoices = { of: (step: string) => Chosen | undefined; choose: (step: string, model: string | null) => void };

/** Saves your choices one after the other, so the newest one for each step wins, also when you choose faster than lgtm answers. */
export function useModelChoices(task: number, sending: Sending): ModelChoices {
  const [chosen, setChosen] = useState<ReadonlyMap<string, Chosen>>(new Map());
  const waiting = useRef(new Map<string, string | null>());
  const isSaving = useRef(false);
  const show = (step: string, one: Chosen) => setChosen((last) => new Map(last).set(step, one));

  /** A choice that you make meanwhile comes in at the end. */
  async function sendWaiting(): Promise<void> {
    for (const [step, model] of waiting.current) {
      waiting.current.delete(step);
      try {
        await ask(`/api/tasks/${task}/model`, post({ step, model }));
      } catch (error) {
        if (!waiting.current.has(step)) show(step, { model, problem: messageOf(error) });
      }
    }
  }

  async function choose(step: string, model: string | null): Promise<void> {
    show(step, { model });
    waiting.current.set(step, model);
    if (isSaving.current) return;
    isSaving.current = true;
    while (waiting.current.size) {
      await sending.run(sendWaiting);
      // The page has what is saved by now, except for what you chose while it loaded.
      const left = new Set(waiting.current.keys());
      setChosen((last) => new Map([...last].filter(([id, { problem }]) => problem || left.has(id))));
    }
    isSaving.current = false;
  }
  return { of: (step) => chosen.get(step), choose: (step, model) => void choose(step, model) };
}

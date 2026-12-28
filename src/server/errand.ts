import type { Errand } from '../core/task.ts';
import type { Host } from '../host/host.ts';
import { limitEnds } from '../host/usage-limit.ts';

/** After this the agent is stopped, so it can't use tokens unseen. */
export const ERRAND_MOST_MS = 15 * 60_000;

export type ErrandWork = { role: string; folder: string; title: string; text: () => string; model?: string; beside?: string };
export type ErrandNews =
  | { kind: 'moved'; errand: Errand }
  | { kind: 'answered'; text: string }
  | { kind: 'failed'; why: string; until?: number };

/**
 * Moves one piece of work for an agent on by one step, or answers null when nothing changed.
 * The caller saves the news, so a new server goes on where the old one stopped.
 */
export async function moveErrand(host: Host, errand: Errand, { role, folder, title, text, model, beside }: ErrandWork): Promise<ErrandNews | null> {
  const moved = (change: Partial<Errand>): ErrandNews => ({ kind: 'moved', errand: { ...errand, ...change } });
  const waits = (waiting: boolean) => (waiting === !!errand.waiting ? null : moved({ waiting }));
  try {
    if (Date.now() - errand.at > ERRAND_MOST_MS) return { kind: 'failed', why: `No answer in ${ERRAND_MOST_MS / 60_000} minutes` };
    if (!errand.agent) return moved({ agent: await host.startAgent({ role, folder, title, ...(model && { model }), ...(beside && { beside }) }) });
    if (!errand.given) {
      const ready = await host.isReady(errand.agent);
      if (ready !== 'ready') return waits(ready === 'waiting');
      await host.giveWork(errand.agent, text());
      return moved({ given: true, waiting: false });
    }
    const state = await host.look(errand.agent);
    if (state === 'gone') return { kind: 'failed', why: 'The adviser stopped before it answered' };
    const answer = state === 'idle' ? await host.readAnswer(errand.agent) : null;
    if (!answer) return waits(state === 'waiting');
    const until = limitEnds(answer.text, Date.now());
    if (until !== null) return { kind: 'failed', why: 'Usage limit reached', until };
    return { kind: 'answered', text: answer.cut ? `${answer.text}… (cut)` : answer.text };
  } catch (error) {
    return { kind: 'failed', why: (error as Error).message };
  }
}

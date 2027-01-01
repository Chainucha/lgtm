import { readResult } from '../core/answer.ts';
import type { Errand } from '../core/task.ts';
import type { Agent, AgentState, Host } from '../host/host.ts';
import { isTooFull, limitEnds, TOO_FULL } from '../host/usage-limit.ts';

/** After this the agent is stopped, so it can't use tokens unseen. */
export const ERRAND_MOST_MS = 15 * 60_000;

const hasResult = (text: string) => readResult(text) !== null;

export type ErrandWork = {
  role: string;
  folder: string;
  title: string;
  text: () => string;
  model?: string;
  /** Tells a whole answer from a note such as "I wait for the tests". */
  isWhole?: (text: string) => boolean;
  /** Stops it earlier than any other, because something waits for it. */
  mostMs?: number;
};
export type ErrandNews =
  | { kind: 'moved'; errand: Errand }
  | { kind: 'answered'; text: string }
  | { kind: 'failed'; why: string; until?: number };

/** What an agent said at the end of its work, or null while more can come. One that rests can still wait for its own command, so there only a whole answer counts. */
export async function answerOf(host: Host, agent: Agent, state: AgentState, isWhole = hasResult): Promise<string | null> {
  if (state !== 'idle' && state !== 'resting') return null;
  const answer = await host.readAnswer(agent);
  return answer !== null && (state === 'idle' || isWhole(answer) || limitEnds(answer, Date.now()) !== null) ? answer : null;
}

/**
 * Moves one piece of work for an agent on by one step, or answers null when nothing changed.
 * The caller saves the news, so a new server goes on where the old one stopped.
 */
export async function moveErrand(host: Host, errand: Errand, { role, folder, title, text, model, isWhole, mostMs = ERRAND_MOST_MS }: ErrandWork): Promise<ErrandNews | null> {
  const moved = (change: Partial<Errand>): ErrandNews => ({ kind: 'moved', errand: { ...errand, ...change } });
  const waits = (waiting: boolean) => (waiting === !!errand.waiting ? null : moved({ waiting }));
  // Waiting for a free place is no work, so the time counts only with an agent.
  const isLate = !!errand.agent && Date.now() - errand.at > mostMs;
  const tooLate: ErrandNews = { kind: 'failed', why: `No answer in ${mostMs / 60_000} minutes` };
  try {
    if (isLate && !errand.given) return tooLate;
    if (!errand.agent) return moved({ agent: await host.startAgent({ role, folder, title, text: text(), ...(model && { model }) }), given: true, at: Date.now() });
    // The same agent goes on with its next piece of work.
    if (!errand.given) {
      await host.tellAgent(errand.agent, text());
      return moved({ given: true, waiting: false });
    }
    const state = await host.look(errand.agent);
    if (state === 'gone') return { kind: 'failed', why: `The ${role} stopped before it answered` };
    // At the end, what a resting agent said last is better than nothing.
    const answer = await answerOf(host, errand.agent, isLate && state === 'resting' ? 'idle' : state, isWhole);
    if (answer === null) return isLate ? tooLate : waits(state === 'waiting');
    const until = limitEnds(answer, Date.now());
    if (until !== null) return { kind: 'failed', why: 'Usage limit reached', until };
    if (isTooFull(answer)) return { kind: 'failed', why: TOO_FULL };
    return { kind: 'answered', text: answer };
  } catch (error) {
    return { kind: 'failed', why: (error as Error).message };
  }
}

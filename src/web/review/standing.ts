import type { Alert } from '../../core/alert.ts';
import { LGTM, MAIN } from '../../core/loop.ts';
import type { Review } from '../api.ts';
import { ago, whoIs } from '../words.ts';

/** How a task stands that you can't say yes to now: one sentence to read first, and the rest. */
export type Standing = { lead: string; text: string; tone: Alert };
type Stood = Pick<Review, 'untold' | 'waitsForChat' | 'answered' | 'now' | 'alert' | 'state' | 'steps' | 'heardAt' | 'path'> & Partial<Pick<Review, 'agents'>>;

const NOTHING_TO_DO = 'You don’t need to do anything.';
const ADVISED = '. The adviser answered';

/** `asks` is true when a chat of the task waits, which the task itself may not know. */
export function standingOf({ untold, waitsForChat, answered, now, alert, state, steps, heardAt, path, agents }: Stood, asks: boolean, at: number): Standing {
  const step = steps.find((one) => one.state === 'now');
  if (asks) return { lead: 'Waits in the terminal', text: '', tone: 'amber' };
  // The line about the message stands right below, with what you can do.
  if (untold) return { lead: 'Your chat did not read the message yet', text: '', tone: 'amber' };
  if (state !== 'running' || !step) {
    // lgtm says the most important thing in its first sentence.
    const [lead = '', ...rest] = now.replace(ADVISED, '').split('. ');
    if (state === 'queued' && rest.length) return { lead, text: `${rest.join('. ')}.`, tone: alert };
    return { lead, text: rest.join('. ') || (alert === 'grey' && (state === 'ready' || state === 'paused') ? NOTHING_TO_DO : ''), tone: alert };
  }
  if (alert === 'red') return { lead: 'Gone silent', text: `${step.name}, done by ${whoIs(step.who)}${heardAt ? `, no sign of life for ${ago(heardAt, at)}` : ''}.`, tone: 'red' };
  if (alert === 'amber' && step.who !== MAIN) return { lead: 'Waits in the terminal', text: '', tone: 'amber' };
  if (alert === 'amber') {
    const since = path.findLast(({ go, what }) => !go && what === now)?.at;
    return { lead: now, text: since === undefined ? '' : `That was ${ago(since, at)} ago.`.replace('now ago', 'just now'), tone: 'amber' };
  }
  if (waitsForChat) return { lead: 'Your chat gets this step when it is free', text: NOTHING_TO_DO, tone: 'grey' };
  if (answered) return { lead: now, text: NOTHING_TO_DO, tone: 'grey' };
  const since = path.at(-1)?.go?.from;
  const long = since === undefined ? 'now' : ago(since, at);
  return { lead: `${step.who === LGTM ? 'lgtm' : agents && agents.atWork > 1 ? `${agents.atWork} agents` : whoIs(step.who)} ${agents && agents.atWork > 1 ? 'are' : 'is'} at work${long === 'now' ? '' : `, ${long}`}`, text: NOTHING_TO_DO, tone: 'grey' };
}

/** The tasks that a sentence names, such as "Do waits for tasks 3 and 4". */
export const tasksIn = (text: string): number[] => [...text.matchAll(/\btasks? (\d+(?:(?:, | and )\d+)*)/g)].flatMap(([, ids]) => ids!.match(/\d+/g)!.map(Number));

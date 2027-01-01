import { isUntold } from './message.ts';
import { neverReady } from './schedule.ts';
import { asksOf, isOpen, lanesOf, questionOf, stoppedTerminal, type Task } from './task.ts';

/** Red needs you now, amber is ready for you, grey is normal. */
export type Alert = 'red' | 'amber' | 'grey';

/** An agent that asked you something says nothing until it has your answer. */
const isSilent = ({ state }: Task, silentAfterMs: number, at: number) =>
  state.kind === 'running' && !asksOf({ state }) && state.heardAt !== undefined && at - state.heardAt > silentAfterMs;

/** That your chat was not told comes after what really holds the task up. Its page still has a line about the message. */
export const showsUntold = (task: Task, silentAfterMs: number, at: number, all: Task[]): boolean =>
  isUntold(task) && !neverReady(task, all).length && !(task.state.kind === 'running' && task.state.waiting) && !isSilent(task, silentAfterMs, at);

export function alertOf(task: Task, silentAfterMs: number, at: number, all: Task[]): Alert {
  if (task.state.kind === 'needs-you') return 'red';
  if (neverReady(task, all).length || (isOpen(task) && questionOf(task))) return 'amber';
  if (showsUntold(task, silentAfterMs, at, all)) return 'amber';
  const others = isOpen(task) ? lanesOf(task).slice(1) : [];
  if (others.some((lane) => isSilent(lane, silentAfterMs, at))) return 'red';
  if (others.some(({ state }) => state.kind === 'running' && state.waiting)) return 'amber';
  switch (task.state.kind) {
    case 'your-turn':
    case 'remarks':
      return 'amber';
    case 'away':
      return task.state.asks ? 'amber' : 'grey';
    case 'running':
      if (task.state.waiting || stoppedTerminal(task)) return 'amber';
      return isSilent(task, silentAfterMs, at) ? 'red' : 'grey';
    default:
      return 'grey';
  }
}

const SAME_ANSWERS = 3;

/** Routine questions may stop after the same answer three times in a row. The review of proof never may. */
export function mayOfferToStopAsking(question: 'routine' | 'proof', answers: string[]): boolean {
  const last = answers.slice(-SAME_ANSWERS);
  return question === 'routine' && last.length === SAME_ANSWERS && new Set(last).size === 1;
}

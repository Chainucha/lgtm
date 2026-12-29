import { neverReady } from './schedule.ts';
import { isOpen, stoppedTerminal, type Task } from './task.ts';

/** Red needs you now, amber is ready for you, grey is normal. */
export type Alert = 'red' | 'amber' | 'grey';

export function alertOf(task: Task, silentAfterMs: number, at: number, all: Task[]): Alert {
  if (task.state.kind === 'needs-you') return 'red';
  if (neverReady(task, all).length || (task.question !== undefined && isOpen(task))) return 'amber';
  switch (task.state.kind) {
    case 'your-turn':
    case 'remarks':
      return 'amber';
    case 'running':
      if (task.message?.problem) return 'amber';
      if (task.state.waiting || stoppedTerminal(task)) return 'amber';
      return task.state.heardAt !== undefined && at - task.state.heardAt > silentAfterMs ? 'red' : 'grey';
    case 'ready':
    case 'paused':
      return task.message?.problem ? 'amber' : 'grey';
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

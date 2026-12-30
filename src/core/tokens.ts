import { MAIN } from './loop.ts';
import { stepOf, type Task } from './task.ts';

/** A chat that works for a task. An agent and the adviser were started for it, so their whole chat counts. Yours counts only while it does a step. */
export type ChatAtWork = { chat: string; who: 'agent' | 'you' | 'adviser'; run: number; step: string };

/** The chats that use tokens for a task right now. */
export function chatsAtWork(task: Task): ChatAtWork[] {
  const { state, chat, advice, runs, step } = task;
  const at = (who: ChatAtWork['who'], id: string | undefined): ChatAtWork[] => (id === undefined ? [] : [{ chat: id, who, run: runs, step }]);
  return [
    ...(state.kind !== 'running' ? [] : stepOf(task).who === MAIN ? at('you', state.given ? chat?.id : undefined) : at('agent', state.agent?.chat)),
    ...(advice?.kind === 'asked' ? at('adviser', advice.agent?.chat) : []),
  ];
}

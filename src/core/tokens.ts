import { isAgent, MAIN } from './loop.ts';
import { stepOf, type Task } from './task.ts';
import { SUGGESTED_LIMIT } from './weigh.ts';

/** The limit that counts for a task, in weighted tokens. Your own one for the task wins over the one in Settings. Only a loop on auto always has one. */
export function limitFor({ loop, tokenLimit }: { loop: Pick<Task['loop'], 'rounds'> } & Pick<Task, 'tokenLimit'>, inSettings: number | undefined): number | null {
  if (loop.rounds === 'auto') return tokenLimit ?? inSettings ?? SUGGESTED_LIMIT;
  return tokenLimit === undefined ? (inSettings ?? null) : tokenLimit;
}

/** A chat that works for a task. An agent and the adviser were started for it, so their whole chat counts. Yours counts only while it does a step. */
export type ChatAtWork = { chat: string; who: 'agent' | 'you' | 'adviser'; run: number; step: string };

/** The chats that use tokens for a task right now. */
export function chatsAtWork(task: Task): ChatAtWork[] {
  const { state, chat, advice, runs, step } = task;
  const at = (who: ChatAtWork['who'], id: string | undefined): ChatAtWork[] => (id === undefined ? [] : [{ chat: id, who, run: runs, step }]);
  const running = state.kind === 'running' ? state : undefined;
  const own = stepOf(task);
  return [
    ...(isAgent(own) ? at('agent', running?.agent?.chat) : []),
    ...(own.who === MAIN && running?.given ? at('you', chat?.id) : []),
    ...(advice?.kind === 'asked' ? at('adviser', advice.agent?.chat) : []),
  ];
}

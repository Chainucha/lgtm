/** Every task works on its own branch, also an older one in the normal folder. */
export const branchOf = (task: number) => `lgtm/task-${task}`;
/** The number of the task that a branch belongs to, or null for any other branch. Each other agent of a swarm has one too, such as `lgtm/task-3-2`. */
export const taskOn = (branch: string): number | null => Number(/^lgtm\/task-(\d+)(?:-\d+)?$/i.exec(branch)?.[1] ?? 0) || null;

/** Where a task's work happens. */
export type Place =
  /** Not chosen yet, because the task is still in the queue. `folder` is the one of the project. */
  | { kind: 'none'; folder: string }
  /** Your own folder and ports. Only a task from before every task got a copy has it. */
  | { kind: 'normal'; folder: string }
  | { kind: 'copy'; folder: string; branch: string; address: string; firstPort: number };

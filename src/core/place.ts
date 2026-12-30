/** Where a task's work happens. The first task of a project uses your normal folder and ports. */
/** Every task works on its own branch, also in the normal folder. */
export const branchOf = (task: number) => `lgtm/task-${task}`;

export type Place =
  /** Not chosen yet, because the task is still in the queue. `folder` is the one of the project. */
  | { kind: 'none'; folder: string }
  | { kind: 'normal'; folder: string }
  | { kind: 'copy'; folder: string; branch: string; address: string; firstPort: number };

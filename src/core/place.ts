/** Where a task's work happens. The first task of a project uses your normal folder and ports. */
/** Every task works on its own branch, also in the normal folder. */
export const branchOf = (task: number) => `lgtm/task-${task}`;

export type Place =
  | { kind: 'normal'; folder: string }
  | { kind: 'copy'; folder: string; branch: string; address: string; firstPort: number };

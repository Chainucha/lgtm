/** Where a task's work happens. The first task of a project uses your normal folder and ports. */
export type Place =
  | { kind: 'normal'; folder: string }
  | { kind: 'copy'; folder: string; branch: string; address: string; firstPort: number };

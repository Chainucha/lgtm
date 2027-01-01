import type { SwarmFolders } from './swarm.ts';

/** For tests. Every folder works at once and holds nothing. */
export const fakeSwarmFolders = (change: Partial<SwarmFolders> = {}): SwarmFolders => ({
  hasChecks: () => true,
  choosePlaces: async ({ id }, numbers, use) => use(numbers.map((agent, i) => ({ kind: 'copy', folder: `C:/shop.worktrees/task-${id}-${agent}`, branch: `lgtm/task-${id}-${agent}`, address: `task-${id}-${agent}.localhost`, firstPort: 4700 + i * 10 }))),
  makeCopy: async () => {},
  changedFiles: async () => [],
  join: async () => ({ state: 'joined' }),
  install: async () => {},
  has: async () => true,
  clean: async () => null,
  ...change,
});

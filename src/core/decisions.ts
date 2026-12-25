import type { Decision } from './task.ts';

/** A decision with the ones that follow from it. `number` is its place in the task, which people and agents type. */
export type Branch<T> = { item: T; number: number; parent: Branch<T> | null; answers: Branch<T>[] };

/**
 * Hangs each decision under the one it follows from, in the order they were made.
 * The commands refuse a circle, but a file can hold anything: when a parent is missing, or decisions point at each other, they stand at the top.
 */
export function treeOf<T>(items: T[], decisionOf: (item: T) => Pick<Decision, 'id' | 'after'>): Branch<T>[] {
  const branches = items.map((item, i): Branch<T> => ({ item, number: i + 1, parent: null, answers: [] }));
  const byId = new Map(branches.map((branch) => [decisionOf(branch.item).id, branch]));
  const above = (branch: Branch<T>) => byId.get(decisionOf(branch.item).after ?? '');
  const inCircle = (branch: Branch<T>) => {
    const seen = new Set<Branch<T>>();
    for (let up = above(branch); up && !seen.has(up); up = above(up)) {
      if (up === branch) return true;
      seen.add(up);
    }
    return false;
  };
  for (const branch of branches) {
    const parent = above(branch);
    if (!parent || inCircle(branch)) continue;
    branch.parent = parent;
    parent.answers.push(branch);
  }
  return branches.filter(({ parent }) => !parent);
}

/** All decisions of a tree, each question before its answers. */
export const inOrder = <T>(branches: Branch<T>[]): Branch<T>[] => branches.flatMap((branch) => [branch, ...inOrder(branch.answers)]);

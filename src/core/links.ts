/** The way from one task to another through what each one waits for, or null when there is none. */
function wayTo(goal: number, from: number, afterOf: (id: number) => number[], seen = new Set<number>()): number[] | null {
  if (from === goal) return [goal];
  if (seen.has(from)) return null;
  seen.add(from);
  for (const next of afterOf(from)) {
    const way = wayTo(goal, next, afterOf, seen);
    if (way) return [from, ...way];
  }
  return null;
}

/** Why a task can't wait for these tasks, or null when it can. */
export function circleProblem(task: number, after: number[], afterOf: (id: number) => number[]): string | null {
  for (const first of after) {
    if (first === task) return `Task ${task} can't wait for itself`;
    const way = wayTo(task, first, afterOf);
    if (!way) continue;
    const links = way.slice(1).map((next, i) => `${way[i]} after ${next}`);
    const through = links.length > 1 ? ` (${links.join(', ')})` : '';
    return `Task ${first} already waits for task ${task}${through}, so task ${task} can't wait for task ${first}`;
  }
  return null;
}

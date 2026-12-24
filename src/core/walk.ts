import type { Loop } from './loop.ts';
import { apply, createTask, isOpen, stepOf, type Task, type TaskEvent } from './task.ts';

export type Move = { from: Task; event: TaskEvent; to: Task };

const AT = 0;

function choices(task: Task): TaskEvent[] {
  const { state, runs: run } = task;
  switch (state.kind) {
    case 'ready':
    case 'paused':
      return [{ kind: 'started' }];
    case 'running':
      return [
        { kind: 'passed', run, why: '', proof: [] },
        { kind: 'failed', run, why: '', proof: [] },
        { kind: 'limit-hit', run, until: AT },
      ];
    case 'your-turn':
      return [{ kind: 'approved', parts: [] }, { kind: 'changes-requested', why: '' }];
    case 'needs-you':
      return [{ kind: 'retried', why: '' }, { kind: 'abandoned', why: '' }];
    case 'done':
    case 'abandoned':
      return [];
  }
}

export function label(task: Task): string {
  const where = isOpen(task) ? `${stepOf(task).name} ${task.state.kind}` : task.state.kind;
  const failed = Object.entries(task.fails).map(([id, n]) => `${id} failed ${n}`);
  return failed.length ? `${where} (${failed.join(', ')})` : where;
}

/** Every move a task can make in a loop, each once. */
export function walk(loop: Loop): Move[] {
  const start = createTask(1, { project: 'p', title: 't', decisions: [], parts: [], loop, terminal: 't', place: { kind: 'normal', folder: 'f' } }, AT);
  const seen = new Set([label(start)]);
  const queue = [start];
  const moves: Move[] = [];
  for (const from of queue) {
    for (const event of choices(from)) {
      const to = apply(from, event, AT);
      moves.push({ from, event, to });
      if (seen.has(label(to))) continue;
      seen.add(label(to));
      queue.push(to);
    }
  }
  return moves;
}

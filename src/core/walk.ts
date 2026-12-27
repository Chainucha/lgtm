import { LGTM, looksAfterYou, type Loop } from './loop.ts';
import { apply, createTask, isOpen, mayAskForNames, stepOf, type Task, type TaskEvent } from './task.ts';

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
        // Only a merge can meet something that you have to solve first.
        ...(stepOf(task).does === 'merge' ? [{ kind: 'broke' as const, run, why: '', proof: [], stop: true as const }] : []),
        { kind: 'passed', run, why: '', proof: [] },
        ...(looksAfterYou(task.loop, task.step) ? [{ kind: 'remarked' as const, run, why: '', proof: [], list: [''] }] : []),
        { kind: 'failed', run, why: '', proof: [] },
        { kind: 'broke', run, why: '', proof: [] },
        ...(stepOf(task).who === LGTM && mayAskForNames(task) ? [{ kind: 'misnamed' as const, run, why: '', proof: [] }] : []),
        { kind: 'limit-hit', run, until: AT },
      ];
    case 'your-turn':
      return [{ kind: 'approved', parts: [] }, { kind: 'changes-requested', why: '' }];
    case 'remarks':
      return [{ kind: 'changes-requested', why: '' }, { kind: 'went-on' }, { kind: 'abandoned', why: '' }];
    case 'needs-you':
      return [{ kind: 'retried', why: '' }, { kind: 'retried', why: '', change: true }, { kind: 'abandoned', why: '' }];
    case 'done':
    case 'abandoned':
      return [];
  }
}

function stateName({ state }: Task): string {
  if (state.kind === 'running' && state.again) return 'running, second try';
  if (state.kind === 'paused' && state.why !== undefined) return 'waits for a second try';
  return state.kind === 'needs-you' && state.unjudged ? 'needs-you, not judged' : state.kind;
}

export function label(task: Task): string {
  const where = isOpen(task) ? `${stepOf(task).name} ${stateName(task)}` : task.state.kind;
  const failed = Object.entries(task.fails).map(([id, n]) => `${id} failed ${n}`);
  if (task.namesAsked && isOpen(task)) failed.push('asked for test names');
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
      const to = apply(from, event, from.state.kind === 'paused' ? from.state.until : AT);
      moves.push({ from, event, to });
      if (seen.has(label(to))) continue;
      seen.add(label(to));
      queue.push(to);
    }
  }
  return moves;
}

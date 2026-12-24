import { isAgent, type Loop, type Step, YOU } from './loop.ts';

export type Risk = 'low' | 'medium' | 'high';
export type Part = { id: string; name: string; risk: Risk; changesDatabase: boolean };
export type Decision = { id: string; text: string };

export type TaskState =
  | { kind: 'ready' }
  | { kind: 'running'; run: number; heardAt?: number }
  | { kind: 'paused'; until: number }
  | { kind: 'your-turn'; approved: string[] }
  | { kind: 'needs-you'; why: string }
  | { kind: 'done' }
  | { kind: 'abandoned'; why: string };

export type Task = {
  id: number;
  project: string;
  title: string;
  decisions: Decision[];
  parts: Part[];
  /** A copy, so editing a team never changes a running task. */
  loop: Loop;
  step: string;
  state: TaskState;
  runs: number;
  fails: Record<string, number>;
  /** When this task first said it changes the database. The earliest task goes first. */
  databaseSince?: number;
};

export type NewTask = Pick<Task, 'project' | 'title' | 'decisions' | 'parts' | 'loop'>;

type Outcome = { why: string; proof: string[] };

/** `run` names the start that an answer belongs to, so a late answer from an older run is ignored. */
export type TaskEvent =
  | { kind: 'started' }
  | ({ kind: 'passed'; run: number } & Outcome)
  | ({ kind: 'failed'; run: number } & Outcome)
  | { kind: 'limit-hit'; run: number; until: number }
  | { kind: 'parts-set'; parts: Part[] }
  | { kind: 'approved'; parts: string[] }
  | { kind: 'changes-requested'; why: string; to?: string }
  | { kind: 'retried'; why: string }
  | { kind: 'abandoned'; why: string };

export class NotAllowed extends Error {}

export const isOpen = (task: Task) => task.state.kind !== 'done' && task.state.kind !== 'abandoned';

export function stepOf(task: Task, id = task.step): Step {
  const step = task.loop.steps.find((s) => s.id === id);
  if (!step) throw new Error(`Task ${task.id} has no step "${id}"`);
  return step;
}

const riskOf = (part: Part): Part => (part.changesDatabase ? { ...part, risk: 'high' } : part);

function withParts(task: Task, parts: Part[], at: number): Task {
  const { databaseSince = at, ...rest } = task;
  const checked = { ...rest, parts: parts.map(riskOf) };
  return parts.some((part) => part.changesDatabase) ? { ...checked, databaseSince } : checked;
}

export function createTask(id: number, input: NewTask, at: number): Task {
  const first = input.loop.steps[0]!;
  const task: Task = {
    ...input,
    id,
    loop: structuredClone(input.loop),
    step: first.id,
    state: { kind: 'ready' },
    runs: 0,
    fails: {},
  };
  return withParts(task, input.parts, at);
}

function enter(task: Task, id: string): Task {
  const yours = stepOf(task, id).who === YOU;
  return { ...task, step: id, state: yours ? { kind: 'your-turn', approved: [] } : { kind: 'ready' } };
}

function finishStep(task: Task): Task {
  const steps = task.loop.steps;
  const next = steps[steps.findIndex((step) => step.id === task.step) + 1];
  const { [task.step]: _, ...fails } = task.fails;
  return next ? enter({ ...task, fails }, next.id) : { ...task, fails, state: { kind: 'done' } };
}

function failStep(task: Task, why: string): Task {
  const step = stepOf(task);
  const count = (task.fails[step.id] ?? 0) + 1;
  const failed = { ...task, fails: { ...task.fails, [step.id]: count } };
  return count >= step.tries
    ? { ...failed, state: { kind: 'needs-you', why } }
    : enter(failed, step.if_fails ?? step.id);
}

function approve(task: Task, already: string[], ids: string[]): Task {
  const chosen = ids.map((id) => {
    const part = task.parts.find((p) => p.id === id);
    if (!part) throw new NotAllowed(`Task ${task.id} has no part "${id}"`);
    return part;
  });
  if (chosen.length > 1 && chosen.some((part) => part.risk === 'high')) {
    throw new NotAllowed('Approve each high-risk part on its own');
  }
  if (task.parts.length > 0 && chosen.length === 0) throw new NotAllowed('Say which parts you approve');
  const approved = [...new Set([...already, ...ids])];
  const all = task.parts.every((part) => approved.includes(part.id));
  return all ? finishStep(task) : { ...task, state: { kind: 'your-turn', approved } };
}

/** Returns the same task object when the event changes nothing. */
export function apply(task: Task, event: TaskEvent, at: number): Task {
  const { state } = task;
  const refuse = (): never => {
    throw new NotAllowed(`Task ${task.id} is "${state.kind}" at "${stepOf(task).name}", so it can't take "${event.kind}"`);
  };

  switch (event.kind) {
    case 'started': {
      const due = state.kind === 'ready' || (state.kind === 'paused' && state.until <= at);
      if (!due) return refuse();
      const run = task.runs + 1;
      const heard = isAgent(stepOf(task)) ? { heardAt: at } : {};
      return { ...task, runs: run, state: { kind: 'running', run, ...heard } };
    }
    case 'passed':
    case 'failed':
    case 'limit-hit':
      if (event.run > task.runs) return refuse();
      if (state.kind !== 'running' || state.run !== event.run) return task;
      if (event.kind === 'passed') return finishStep(task);
      if (event.kind === 'failed') return failStep(task, event.why);
      return { ...task, state: { kind: 'paused', until: event.until } };
    case 'parts-set':
      if (!isOpen(task) || state.kind === 'your-turn') return refuse();
      return withParts(task, event.parts, at);
    case 'approved':
      return state.kind === 'your-turn' ? approve(task, state.approved, event.parts) : refuse();
    case 'changes-requested': {
      if (state.kind !== 'your-turn') return refuse();
      const to = event.to ?? stepOf(task).if_fails;
      if (to === undefined) throw new NotAllowed('Say which step should make the change');
      const order = task.loop.steps.map((step) => step.id);
      if (!order.includes(to) || order.indexOf(to) >= order.indexOf(task.step)) {
        throw new NotAllowed(`"${to}" is not a step before your review`);
      }
      return enter({ ...task, fails: {} }, to);
    }
    case 'retried':
      return state.kind === 'needs-you'
        ? enter({ ...task, fails: {} }, stepOf(task).if_fails ?? task.step)
        : refuse();
    case 'abandoned':
      return isOpen(task) ? { ...task, state: { kind: 'abandoned', why: event.why } } : refuse();
  }
}

export type HistoryLine = { step: string; what: string; went: 'well' | 'badly' | null; why: string; proof: string[] };

export function describe(before: Task, event: TaskEvent, after: Task): HistoryLine {
  const step = stepOf(before);
  const line = (what: string, went: HistoryLine['went'] = null, why = '', proof: string[] = []) => ({
    step: step.id, what, went, why, proof,
  });
  switch (event.kind) {
    case 'started':
      return line(`${step.name} started, done by ${step.who}`);
    case 'passed':
      return line(`${step.name} passed`, 'well', event.why, event.proof);
    case 'failed':
      return line(`${step.name} failed, try ${after.fails[step.id]} of ${step.tries}`, 'badly', event.why, event.proof);
    case 'limit-hit':
      return line(`${step.name} paused until ${new Date(event.until).toISOString()}`, null, 'Usage limit reached');
    case 'parts-set':
      return line(`Parts set: ${after.parts.map((part) => `${part.name} (${part.risk})`).join(', ') || 'none'}`);
    case 'approved': {
      const names = before.parts.filter((part) => event.parts.includes(part.id)).map((part) => part.name);
      return line(names.length ? `You approved ${names.join(', ')}` : 'You approved the result', 'well');
    }
    case 'changes-requested':
      return line(`You asked for changes, back to ${stepOf(after).name}`, 'badly', event.why);
    case 'retried':
      return line(`You asked for another try, back to ${stepOf(after).name}`, null, event.why);
    case 'abandoned':
      return line('You abandoned the task', null, event.why);
  }
}

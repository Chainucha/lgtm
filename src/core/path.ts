import { judgesRound, type Step, YOU } from './loop.ts';
import { type HistoryLine, NEW_TRY, type Task, type TaskEvent } from './task.ts';

export type LineKind = TaskEvent['kind'] | 'created';
/** `kind` is null for a line that was saved before lgtm kept it. */
export type HistoryRow = HistoryLine & { at: number; kind: LineKind | null };

/** One time that a step was done, in ms. `back` is the step where the work went on after it did not go well, or null while it went nowhere. */
export type Go = { step: string; from: number } & (
  | { went: 'now' }
  | { went: 'passed'; to: number }
  /** `tryNo` counts the failed tries in a row, the way the task counts them before it stops. In a loop the rounds count instead, and `round` is the one it ended. */
  | { went: 'failed'; to: number; tryNo: number; back: string | null; round?: number }
  | { went: 'sent back'; to: number; back: string | null }
);

/** A line of the story. A start and its result are one line with a `go`. What you decided and the like has none. */
export type PathLine = Omit<HistoryLine, 'step' | 'went'> & { at: number; go: Go | null };

/** The only place that reads the words of a line, and only of lines without a kind. These words never change again. `started` says that a start has no result yet. */
export function oldKind({ what, went }: HistoryRow, step: Step | undefined, started: boolean): LineKind | null {
  if (went === 'well') return step?.who === YOU ? 'approved' : 'passed';
  if (went === 'badly') return step?.who === YOU ? 'changes-requested' : started ? 'failed' : 'place-failed';
  if (step && what === `${step.name} started, done by ${step.who}`) return 'started';
  if (step && what.startsWith(`${step.name} paused until `)) return 'limit-hit';
  return what.startsWith(NEW_TRY) ? 'retried' : null;
}

/** What the task really did, oldest first. The last line is where it is now, with `now` as its words. An abandoned task is nowhere. */
export function pathOf(task: Pick<Task, 'loop' | 'rounds' | 'step' | 'state'>, history: HistoryRow[], now: string): PathLine[] {
  const { steps } = task.loop;
  const placeOf = (id: string) => steps.findIndex((step) => step.id === id);
  const path: PathLine[] = [];
  const fails = new Map<string, number>();
  let rounds = 0;
  let started: PathLine | null = null;
  let arrived = history[0]?.at ?? 0;
  /** The first agent of a swarm finished a piece, and the step goes on until all of them are done. */
  let isShared = false;
  let bad: Extract<Go, { back: string | null }> | null = null;
  const reach = (id: string) => {
    if (bad && bad.step !== id && placeOf(id) < placeOf(bad.step)) bad.back = id;
    if (bad?.step !== id) bad = null;
  };

  history.forEach((line, i) => {
    const { at, step, what, why, proof, model } = line;
    reach(step);
    const own: PathLine = { at, what, why, proof, ...(model && { model }), go: null };
    const kind = line.kind ?? oldKind(line, steps[placeOf(step)], started !== null);
    /** The result takes the place of its start. */
    const end = (go: Go) => {
      if (started) Object.assign(started, { ...own, at: started.at, go });
      else path.push({ ...own, go });
      started = null;
      isShared = false;
      arrived = at;
    };
    switch (kind) {
      case 'started':
        path.push(own);
        if (!isShared) started = own;
        return;
      case 'own-done':
        isShared = true;
        break;
      case 'passed':
      case 'remarked':
        fails.delete(step);
        return end({ step, from: started?.at ?? arrived, went: 'passed', to: at });
      case 'failed': {
        const tryNo = (fails.get(step) ?? 0) + 1;
        fails.set(step, tryNo);
        const round = judgesRound(task.loop, step) ? task.rounds?.[rounds++]?.number : undefined;
        bad = { step, from: started?.at ?? arrived, went: 'failed', to: at, tryNo, back: null, ...(round !== undefined && { round }) };
        return end(bad);
      }
      case 'changes-requested':
        fails.clear();
        bad = { step, from: arrived, went: 'sent back', to: at, back: null };
        return end(bad);
      case 'approved': {
        const isLast = i === history.length - 1;
        const movedOn = isLast ? task.step !== step || task.state.kind === 'done' : history[i + 1]!.step !== step;
        return movedOn ? end({ step, from: arrived, went: 'passed', to: at }) : void path.push(own);
      }
      case 'retried':
        fails.clear();
        arrived = at;
        break;
      case 'let-in':
      case 'went-on':
      case 'limit-hit':
      case 'over-limit':
      case 'limit-lifted':
      case 'one-more-step':
      case 'broke':
      case 'overtaken':
      case 'went-out':
      case 'misnamed':
      case 'place-ready':
      case 'place-failed':
        arrived = at;
    }
    path.push(own);
  });
  reach(task.step);

  if (task.state.kind === 'abandoned') return path;
  const running = task.state.kind === 'running' || task.state.kind === 'away' || (isShared && task.state.kind === 'ready') ? (started as PathLine | null) : null;
  const from = running?.at ?? arrived;
  return [...path.filter((line) => line !== running), { at: from, what: now, why: '', proof: [], go: { step: task.step, from, went: 'now' } }];
}

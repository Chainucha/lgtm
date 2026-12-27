import { LGTM, type Loop, YOU } from './loop.ts';
import type { HistoryRow, LineKind, PathLine } from './path.ts';

/** Where the time of a task went, in ms. It explains one task and is no score. */
export type Times = {
  /** From the start to the end, or until now. */
  all: number;
  /** The task could not go on without you: your check, a question, a choice, or a stop. Nights count too. */
  you: number;
  /** lgtm ran checks or merged. */
  lgtm: number;
  /** How often you looked at a result. */
  looks: number;
};

type Span = [from: number, to: number];

/** Two reasons to wait can overlap, and that time counts once. */
function lengthOf(spans: Span[]): number {
  let end = -Infinity;
  let sum = 0;
  for (const [from, to] of spans.toSorted((a, b) => a[0] - b[0])) {
    sum += Math.max(0, to - Math.max(from, end));
    end = Math.max(end, to);
  }
  return sum;
}

/** From each line that opens to the next one that closes. What is still open lasts until `end`. */
function between(history: HistoryRow[], end: number, opens: (line: HistoryRow, i: number) => boolean, ...closes: LineKind[]): Span[] {
  return history.flatMap((line, i): Span[] => (opens(line, i) ? [[line.at, history.slice(i + 1).find(({ kind }) => kind !== null && closes.includes(kind))?.at ?? end]] : []));
}

/** `stopped` is true while the task waits for you to try again. */
export function timesOf({ steps }: Loop, history: HistoryRow[], path: PathLine[], { open, stopped }: { open: boolean; stopped: boolean }, now: number): Times {
  const start = history[0]?.at ?? now;
  const end = open ? now : (history.at(-1)?.at ?? now);
  const whoOf = (id: string) => steps.find((step) => step.id === id)?.who;
  const spansOf = (who: string): Span[] =>
    path.flatMap(({ go }) => (go && whoOf(go.step) === who && (go.went !== 'now' || open) ? [[go.from, go.went === 'now' ? end : go.to]] : []));
  const checks = spansOf(YOU);
  const questions = between(history, end, ({ kind }) => kind === 'asked', 'decided');
  // A stop has no line of its own. It is a failure after which nothing started until you asked for another try.
  const isStop = ({ kind }: HistoryRow, i: number) => {
    if (kind !== 'failed' && kind !== 'broke' && kind !== 'place-failed') return false;
    const next = history.slice(i + 1).find((later) => later.kind === 'started' || later.kind === 'retried' || later.kind === 'place-ready');
    return next ? next.kind === 'retried' : stopped;
  };
  const choices = between(history, end, ({ kind }) => kind === 'remarked', 'changes-requested', 'went-on');
  const stops = between(history, end, isStop, 'retried');
  return { all: end - start, you: lengthOf([...checks, ...questions, ...choices, ...stops]), lgtm: lengthOf(spansOf(LGTM)), looks: checks.length };
}

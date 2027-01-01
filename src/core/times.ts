import { landingOf, LGTM, type Loop, YOU } from './loop.ts';
import { type HistoryRow, type LineKind, oldKind, type PathLine } from './path.ts';

/**
 * Where the time of one step went, in ms. `you` means it could not go on without you, and nights count too. `checks`
 * means lgtm ran checks or merged. `agent` means a worker, also your terminal, was at it. `waits` means nobody was.
 */
export type StepTime = { step: string; agent: number; checks: number; you: number; waits: number };

/** Where the time of a task went. It explains one task and is no score. */
export type Times = {
  /** From the start to the end, or until now. All parts of all steps add up to it. */
  all: number;
  /** How often you looked at a result. */
  looks: number;
  /** One row for each step that took time, in the order of the loop. */
  steps: StepTime[];
};

export const sumOf = ({ steps }: Times, part: Exclude<keyof StepTime, 'step'>) => steps.reduce((sum, row) => sum + row[part], 0);

type Span = [from: number, to: number];

/** After these lines nobody works on the step until it starts again. */
const ENDS_WORK: LineKind[] = ['passed', 'remarked', 'failed', 'broke', 'misnamed', 'limit-hit', 'place-failed', 'sent-away', 'overtaken', 'closed', 'abandoned'];

/** From each line that opens to the next one that closes. What is still open lasts until `end`. */
function between(history: HistoryRow[], end: number, opens: (line: HistoryRow, i: number) => boolean, ...closes: LineKind[]): Span[] {
  return history.flatMap((line, i): Span[] => (opens(line, i) ? [[line.at, history.slice(i + 1).find(({ kind }) => kind !== null && closes.includes(kind))?.at ?? end]] : []));
}

/** What lgtm writes down after a task ended, such as a folder that it could not delete. It took no time of the task. */
const AFTER_END: LineKind[] = ['mate-cleaned', 'went-out'];
export const untilEnd = (history: HistoryRow[]): HistoryRow[] => history.slice(0, history.findLastIndex(({ kind }) => kind === null || !AFTER_END.includes(kind)) + 1);

/** The time between two lines of a history, and who had the task then. It belongs to the step of the later line. */
export type Stretch = { step: string; from: number; to: number; part: Exclude<keyof StepTime, 'step'> };
type Now = { open: boolean; /** The task waits for you to try again. */ stopped: boolean };

/** `stretches` has one for each line, with the time before it. An open task has one more, until now. `lines` are those of the history, each with its kind when lgtm knows it. */
export function stretchesOf(loop: Loop, history: HistoryRow[], path: PathLine[], { open, stopped }: Now, now: number): { lines: HistoryRow[]; stretches: Stretch[] } {
  const start = history[0]?.at ?? now;
  const end = open ? now : (history.at(-1)?.at ?? now);
  const whoOf = new Map(loop.steps.map((step) => [step.id, step]));

  let atWork = false;
  const lines: HistoryRow[] = [];
  const pieces: { step: string; from: number; to: number; atWork: boolean }[] = [];
  for (const line of history) {
    const kind = line.kind ?? oldKind(line, whoOf.get(line.step), atWork);
    pieces.push({ step: line.step, from: lines.at(-1)?.at ?? start, to: line.at, atWork });
    lines.push({ ...line, kind });
    if (kind === 'started') atWork = true;
    else if (kind && ENDS_WORK.includes(kind)) atWork = false;
  }
  const last = history.at(-1);
  if (open && last) pieces.push({ step: path.at(-1)?.go?.step ?? last.step, from: last.at, to: end, atWork });

  const checks: Span[] = path.flatMap(({ go }) => (go && whoOf.get(go.step)?.who === YOU && (go.went !== 'now' || open) ? [[go.from, go.went === 'now' ? end : go.to]] : []));
  // Your chat can also go on without your answer, and then the question waits for nobody any more.
  const questions = [...between(lines, end, ({ kind }) => kind === 'asked', 'decided', ...ENDS_WORK), ...between(lines, end, ({ kind }) => kind === 'agent-asked', 'answered', 'went-ahead')];
  // A stop has no line of its own. It is a failure after which nothing started until you asked for another try, or gave the task up.
  const isStop = ({ kind }: HistoryRow, i: number) => {
    if (kind !== 'failed' && kind !== 'broke' && kind !== 'place-failed') return false;
    const next = lines.slice(i + 1).find((later) => later.kind === 'started' || later.kind === 'over-limit' || later.kind === 'retried' || later.kind === 'abandoned' || later.kind === 'place-ready');
    return next ? next.kind === 'retried' || next.kind === 'abandoned' : stopped;
  };
  const choices = between(lines, end, ({ kind }) => kind === 'remarked', 'changes-requested', 'went-on');
  const stops = between(lines, end, isStop, 'retried', 'abandoned');
  const overLimit = between(lines, end, ({ kind }) => kind === 'over-limit', 'limit-set', 'limit-lifted', 'one-more-step', 'retried', 'abandoned');
  // Your turn at origin: you merge it there, or lgtm said that it needs you.
  const landing = landingOf(loop);
  const youMerge = landing?.kind === 'branch' || (landing?.kind === 'pull-request' && landing.then === 'you');
  const atOrigin = between(lines, end, ({ kind }) => kind === 'looked' || (kind === 'sent-away' && youMerge), 'passed', 'failed', 'overtaken', 'closed', 'retried', 'abandoned');
  // Each of these begins and ends at a line, so a piece is in one of them as a whole or not at all.
  const yours = [...checks, ...questions, ...choices, ...stops, ...overLimit, ...atOrigin];

  const stretches = pieces.map(({ step, from, to, atWork }): Stretch => {
    const who = whoOf.get(step)?.who;
    return { step, from, to, part: who === YOU || yours.some(([a, b]) => a <= from && to <= b) ? 'you' : !atWork ? 'waits' : who === LGTM ? 'checks' : 'agent' };
  });
  return { lines, stretches };
}

export function timesOf(loop: Loop, all: HistoryRow[], path: PathLine[], state: Now, now: number): Times {
  const history = state.open ? all : untilEnd(all);
  const { stretches } = stretchesOf(loop, history, path, state, now);
  const rows = new Map<string, StepTime>();
  for (const { step, from, to, part } of stretches) {
    if (to === from) continue;
    const row = rows.get(step) ?? { step, agent: 0, checks: 0, you: 0, waits: 0 };
    row[part] += to - from;
    rows.set(step, row);
  }
  const isYours = (id: string) => loop.steps.find((step) => step.id === id)?.who === YOU;
  const looks = path.filter(({ go }) => go && isYours(go.step) && (go.went !== 'now' || state.open)).length;
  return { all: (stretches.at(-1)?.to ?? now) - (history[0]?.at ?? now), looks, steps: loop.steps.flatMap(({ id }) => rows.get(id) ?? []) };
}

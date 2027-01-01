import type { Alert } from './alert.ts';
import { workStep, YOU } from './loop.ts';
import { type Evidence, isUnproven, judge, type Judged, whatFailed } from './proof.ts';
import { isOpen, type NotDone, questionOf, stepOf, type Task } from './task.ts';

/** A task in four lines. Each `text` can be read alone, and the rest says where it comes from. */
export type Summary = {
  /** The worker's own sentence, which is no proof. `by` is null while nobody has handed over work. */
  done: { text: string; by: string | null };
  /** Only what lgtm saw itself. `went` is null before the first check. `changed` means that the code is another one since. */
  checked: { text: string; went: 'well' | 'badly' | null; changed?: true };
  /** `said` is the worker's list, or null when it did not say. `unproven` holds the ids of decisions without proof. */
  notDone: { text: string; said: NotDone[] | null; unproven: string[] };
  /** The one thing that waits for you. `choose` is about what an agent found after your yes. `look` is a stop that you solve in a terminal or by hand. */
  needed: { text: string; kind: 'answer' | 'yes' | 'choose' | 'try again' | 'raise' | 'look' | null };
  /** The task went back to the worker, so the first three lines are about the try before. */
  again: boolean;
};

type Known = {
  task: Task;
  /** The last sentence of the worker, as the history has it. */
  said: { who: string; why: string } | null;
  evidence: Evidence | null;
  /** The content of the folder now. */
  version: string;
  alert: Alert;
  /** Where the task is, in one sentence. */
  now: string;
};

const LIST = new Intl.ListFormat('en-GB');
const sentences = (...texts: (string | false | null)[]) => texts.filter(Boolean).join('. ');

function checkedOf({ task, evidence, version }: Known): Summary['checked'] {
  if (!evidence) return { text: 'Nothing checked yet', went: null };
  const failed = whatFailed(evidence);
  const tests = evidence.checks.reduce((sum, check) => sum + (check.tests?.passed ?? 0), 0);
  const passed = evidence.checks.length ? `All checks passed${tests ? `, with ${tests} tests` : ''}` : 'The project file lists no checks';
  const verdicts = judge(task.decisions, evidence, version, task.judged).map(({ verdict }) => verdict);
  const count = (wanted: string) => verdicts.filter((verdict) => verdict === wanted).length;
  const yours = count('yours to judge');
  const met = count('met');
  const proof = verdicts.length > 0 && `${count('proven')} of ${verdicts.length} decisions proven${met ? `, ${met} met as an agent judged` : ''}${yours ? `, ${yours} for you to judge` : ''}`;
  // The folder of an ended task can hold other work by now.
  const changed = isOpen(task) && (!evidence.steady || evidence.version !== version);
  return { text: sentences(failed ?? passed, proof, changed && 'The code changed after that'), went: failed ? 'badly' : 'well', ...(changed && { changed }) };
}

function notDoneOf({ task, said, evidence, version }: Known): Summary['notDone'] {
  const { steps } = task.loop;
  // Before the check nobody can say what has no proof.
  const isPastCheck = evidence !== null || steps.indexOf(stepOf(task)) >= steps.findIndex(({ who }) => who === YOU);
  const open = isPastCheck ? judge(task.decisions, evidence, version, task.judged).filter(({ verdict }) => isUnproven(verdict)) : [];
  const unproven = open.map(({ decision }) => decision.id);
  // An agent looks at these only after the checks.
  const isOfAgent = ({ verdict }: Judged) => verdict !== 'claim only' && verdict !== 'check failed';
  const numbersOf = (some: Judged[]) => some.map(({ decision }) => String(task.decisions.indexOf(decision) + 1));
  const [numbers, notMet] = [numbersOf(open.filter((one) => !isOfAgent(one))), numbersOf(open.filter(isOfAgent))];
  const list = task.notDone?.map(({ part, text }) => (part ? `${task.parts.find(({ id }) => id === part)?.name ?? 'A part'}: ${text}` : text));
  const words = !said ? 'Nothing handed over yet' : !list ? 'The worker did not say' : list.join('; ') || (!unproven.length && 'Nothing, the worker says');
  return {
    text: sentences(words, numbers.length > 0 && `No proof for ${numbers.length === 1 ? 'decision' : 'decisions'} ${LIST.format(numbers)}`, notMet.length > 0 && `No agent found ${notMet.length === 1 ? 'decision' : 'decisions'} ${LIST.format(notMet)} met`),
    said: task.notDone ?? null,
    unproven,
  };
}

function neededOf({ task, alert, now }: Known): Summary['needed'] {
  const { state } = task;
  const asked = isOpen(task) && questionOf(task);
  if (asked) return { text: asked.question, kind: 'answer' };
  if (state.kind === 'your-turn') return { text: 'Your yes, or what should be different', kind: 'yes' };
  if (state.kind === 'remarks') return { text: `Fix what ${stepOf(task).name} found, or go on without`, kind: 'choose' };
  if (state.kind === 'needs-you' && state.over) return { text: sentences(state.over.uncounted ? 'Let one more step run, or abandon the task' : task.loop.rounds === 'auto' ? 'Raise its limit' : 'Raise or remove its limit', state.why), kind: 'raise' };
  if (state.kind === 'needs-you') return { text: sentences('Try again, or abandon the task', state.why), kind: 'try again' };
  if (alert === 'red') return { text: `No sign of life from ${stepOf(task).who}. Look at its terminal`, kind: 'look' };
  return alert === 'amber' ? { text: now, kind: 'look' } : { text: 'Nothing now', kind: null };
}

/** Puts a task into four lines from what is saved. No AI writes them. */
export function summaryOf(known: Known): Summary {
  const { task, said } = known;
  const { steps } = task.loop;
  const work = steps.findIndex(({ id }) => id === workStep(task.loop)?.id);
  return {
    done: said ? { text: said.why, by: said.who } : { text: 'Nothing handed over yet', by: null },
    checked: checkedOf(known),
    notDone: notDoneOf(known),
    needed: neededOf(known),
    again: said !== null && isOpen(task) && steps.indexOf(stepOf(task)) <= work,
  };
}

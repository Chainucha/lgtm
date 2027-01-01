import type { Alert } from './alert.ts';
import { decisionText, isOpen, questionOf, stepOf, type Task, type TaskEvent, waitsForAnswer } from './task.ts';

export const MOST_ATTEMPTS = 3;
const LETTERS = ['A', 'B', 'C'] as const;
export type Letter = (typeof LETTERS)[number];

/** What an attempt is told when you say nothing, so that the attempts differ. */
const WAYS: Record<Letter, string> = {
  A: 'Make the smallest change that meets every decision.',
  B: 'Build the design you would choose if you started fresh.',
  C: 'Question the obvious way first, and then build the best one.',
};

/**
 * Several ordinary tasks that solve the same thing without seeing each other. `id` is the number of the first one, and the others follow it without a gap.
 * `from` is the commit that all of them begin at. `alone` means that the others ended, so this one is a task like any other from then on. `picked` means that they ended by your yes to this one.
 */
export type Contest = { id: number; letter: Letter; of: number; way: string; from?: string; alone?: true; picked?: true };

/** One for each attempt. An empty way gets the usual one. */
export const attemptsFrom = (id: number, ways: string[]): Contest[] =>
  ways.map((way, i) => ({ id, letter: LETTERS[i]!, of: ways.length, way: way || WAYS[LETTERS[i]!] }));

export const attemptIds = ({ id, of }: Pick<Contest, 'id' | 'of'>): number[] => Array.from({ length: of }, (_, i) => id + i);

/** You did not pick yet, and another attempt can still be the one. */
export const isUndecided = ({ contest }: Pick<Task, 'contest'>): boolean => !!contest && !contest.alone;

/** You picked one, or only one is left, or all of them ended. A task without a contest ends by itself. */
export const isDecided = (attempts: Task[]): boolean => attempts.some(({ contest }) => contest?.alone) || !attempts.some(isOpen);

/** All attempts of a contest count as one of the open tasks and as one in the queue. */
export const entryOf = ({ id, contest }: Pick<Task, 'id' | 'contest'>): number => contest?.id ?? id;

/** One task for each entry. */
export const oneEach = <T extends Pick<Task, 'id' | 'contest'>>(tasks: T[]): T[] =>
  tasks.filter((task, i) => tasks.findIndex((other) => entryOf(other) === entryOf(task)) === i);

export const DATABASE_IN_CONTEST = 'This plan changes the database. Two attempts can not do that side by side, so only one may go on, alone. Or ask for another plan that leaves the database as it is';

/** Its plan changes the database, so it waits until it is the only one. */
export const isHeldForDatabase = (task: Task): boolean =>
  isUndecided(task) && task.parts.some(({ changesDatabase }) => changesDatabase) && task.state.kind === 'needs-you';

const isReady = ({ state }: Task) => state.kind === 'your-turn';
/** Nothing happens in it until you do something, and that can wait for the other attempts. */
const isSettled = (task: Task) => isReady(task) || task.state.kind === 'needs-you';

/** What a contest says as a whole. `leads` is the attempt that it speaks for. */
export type ContestState = { words: string; alert: Alert; leads: Task };

/** An attempt that is ready or has stopped waits for the others, but a question can't. `alertOf` says what one attempt needs on its own. */
export function stateOfContest(attempts: Task[], alertOf: (task: Task) => Alert): ContestState {
  const open = attempts.filter(isOpen);
  const ready = open.filter(isReady);
  // The one that you picked can be among the removed ones, and then nobody knows any more.
  if (!open.length) return { words: attempts.length < attempts[0]!.contest!.of ? 'This contest is over' : 'You picked none of the attempts', alert: 'grey', leads: attempts[0]! };
  const busy = open.filter((task) => !isSettled(task));
  if (!busy.length) {
    return ready.length
      ? { words: ready.length === open.length ? 'Ready for you to pick one' : `Ready for you to pick one. ${countWords(ready.length, open.length)}`, alert: 'amber', leads: ready[0]! }
      : { words: open.length === 2 ? 'Both attempts stopped' : 'All attempts stopped', alert: 'red', leads: open[0]! };
  }
  const urgent = busy.find((task) => alertOf(task) === 'red') ?? busy.find((task) => alertOf(task) === 'amber');
  return { words: countWords(ready.length, open.length), alert: urgent ? alertOf(urgent) : 'grey', leads: busy.find(waitsForAnswer) ?? urgent ?? busy[0]! };
}

const countWords = (ready: number, all: number) => `${ready} of ${all} attempts ${ready === 1 ? 'is' : 'are'} ready`;

/** What one attempt does, in a word or two beside the others. */
export function attemptWord(task: Task): string {
  const { name } = stepOf(task);
  switch (task.state.kind) {
    case 'queued':
      return 'In the queue';
    case 'your-turn':
      return 'Ready';
    case 'needs-you':
      return `Stopped at ${name}`;
    case 'running':
      return questionOf(task) ? 'Asks you' : name;
    case 'done':
      return 'Done';
    case 'abandoned':
      return 'Ended';
    default:
      return `${name}, waits`;
  }
}

/** An attempt that is ready has no agent, so what you decide now only shows on its page. Empty when none of these is ready. */
export const unheardWords = (attempts: { letter: Letter; state: Task['state']['kind'] }[]): string =>
  attempts.filter(({ state }) => state === 'your-turn').map(({ letter }) => `Attempt ${letter} is ready already, so no agent there hears this. If it changes something for ${letter}, press "Ask ${letter} for a change" on the page of the contest.`).join(' ');

type Decided = Extract<TaskEvent, { kind: 'decided' | 'answered' }>;
/** What you decided in one attempt, for another one. There it answers no question, and the decision it follows from can have another number or be missing. */
export function alsoDecided(from: Task, event: Decided, to: Task): Decided {
  const { under, mine, judge } = event;
  const parent = under === undefined ? undefined : from.decisions[under - 1]?.text;
  const at = to.decisions.findIndex(({ text }) => text === parent) + 1;
  return { kind: 'decided', text: decisionText(from, event), ...(at > 0 && { under: at }), ...(mine && { mine }), ...(judge && { judge }) };
}

/** For your chat. An agent at work never gets it. */
export function contestWords({ id, contest }: { id: number; contest: Contest }): string {
  const others = attemptIds(contest).flatMap((other, i) => (other === id ? [] : [`task ${other} (attempt ${LETTERS[i]})`]));
  return `Attempt ${contest.letter} of ${contest.of} in a contest. The others: ${others.join(', ')}. ${contest.alone ? 'This one goes on alone.' : 'The user picks one of them.'} Its way: ${contest.way}`;
}

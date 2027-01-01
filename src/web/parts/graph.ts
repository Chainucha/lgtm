import { isAgent, MAIN } from '../../core/loop.ts';
import { helpersOf } from '../../core/parts.ts';
import type { Review, SessionLine } from '../api.ts';
import { agentWorkers, doStep, helperWorkers, type SeenHelper, seenHelpers, type State, terminalState, terminalWorker, type Worker } from './workers.ts';

type Part = Review['parts'][number];
type Seen = Pick<Review, 'id' | 'parts' | 'steps' | 'loop' | 'path' | 'state' | 'open' | 'yourTurn' | 'alert' | 'question' | 'inShort'> & Partial<Pick<Review, 'agents' | 'swarm'>>;
/** `after` holds the numbers of the parts it comes after. `notes` say why it is in this state. */
export type PartCard = { id: string; number: number; name: string; state: State; after: number[]; notes: string[]; high: boolean; changesDatabase: boolean; workers: Worker[] };
/** `lit`: somebody works on the part it leads to. */
export type Arrow = { from: number; to: number; lit: boolean };
export type PartGraph = {
  parts: PartCard[];
  arrows: Arrow[];
  /** What belongs to no single part. `needs` is what waits for you, for as far as lgtm can't know which part it is about. */
  whole: { needs: string | null; workers: Worker[]; note: string };
};

const LIST = new Intl.ListFormat('en-GB');
export const partsWords = (numbers: number[]) => `${numbers.length === 1 ? 'part' : 'parts'} ${LIST.format(numbers.map(String))}`;
/** Only its yes is still open, so what comes after it does not wait. */
const isMade = (state: State) => state === 'done' || state === 'needs';

/**
 * The parts of a task as cards with arrows, and who works on each, from what is saved and the chats that run.
 * A state never comes from a helper that is finished, because helpers are forgotten and the state must stay. `sessions` is null until they are known.
 */
export function partGraphOf(review: Seen, sessions: SessionLine[] | null, now: number): PartGraph {
  const { id: task, parts, steps, loop, inShort, state, open, yourTurn, path } = review;
  const chats = (sessions ?? []).map((chat) => ({ task: chat.task, helpers: seenHelpers(chat) }));
  const own = (sessions ?? []).filter((chat) => chat.task === task);
  const helpers = helpersOf<SeenHelper>({ id: task, parts }, chats);

  const work = doStep(review);
  // The others of a swarm go on while the first agent is done.
  const isAtWork = (state === 'running' || !!review.agents?.atWork) && steps.findIndex((step) => step.state === 'now') === loop.findIndex((step) => step === work);
  const isTerminals = isAtWork && work?.who === MAIN;
  const agent = work && isAgent(work) ? work.who : undefined;
  // Whoever does the step itself: your terminal, or an agent in its place.
  const worker = isTerminals ? terminalState(review, own.find(({ step }) => step === null)) : !isAtWork || !agent ? 'waiting' : review.alert === 'grey' ? 'working' : 'needs';

  const wasHandedOver = inShort.done.by !== null;
  const isOver = wasHandedOver && !inShort.again;
  const { said } = inShort.notDone;
  const leftOut = ({ id }: Part) => said?.filter(({ part }) => part === id).map(({ text }) => text) ?? [];
  const isBegun = ({ startedAt, doneAt }: Part) => startedAt !== undefined && doneAt === undefined && !isOver;

  function stateOf(part: Part): State {
    if (isAtWork && helpers.parts[part.id]!.some((helper) => helper.now === 'working')) return 'working';
    if (isBegun(part)) return worker === 'working' ? 'working' : 'waiting';
    if (yourTurn && part.risk === 'high' && !part.approved) return 'needs';
    if (part.doneAt !== undefined) return 'done';
    if (leftOut(part).length) return 'left';
    if (!wasHandedOver) return 'waiting';
    return said || state === 'done' ? 'done' : 'unknown';
  }
  const states = parts.map(stateOf);
  const afterOf = ({ after = [] }: Part) => after.map((id) => parts.findIndex((part) => part.id === id) + 1);

  const anyHelper = helpers.whole.length > 0 || Object.values(helpers.parts).some((all) => all.length > 0);
  const hasBegun = wasHandedOver || parts.some(({ startedAt, doneAt }) => startedAt !== undefined || doneAt !== undefined);
  const areGone = sessions !== null && !own.length && !anyHelper && hasBegun;

  function workersOf(part: Part): Worker[] {
    const { startedAt, doneAt } = part;
    const itself = startedAt === undefined ? [] : [
      doneAt === undefined ? terminalWorker(worker, 'Does this part itself', startedAt, now, agent) : terminalWorker('done', 'Did this part itself', startedAt, doneAt, agent),
    ];
    return [...itself, ...helperWorkers(helpers.parts[part.id]!, now)];
  }

  function notesOf(part: Part, state: State, isKnown: boolean): string[] {
    const before = afterOf(part).filter((number) => !isMade(states[number - 1]!));
    const left = leftOut(part);
    const why: Partial<Record<State, string>> = {
      needs: 'Waits for its own yes from you.',
      waiting: isBegun(part) ? 'Begun, not finished yet.' : before.length ? `Needs ${partsWords(before)} first.` : '',
      unknown: 'The worker did not say if it is finished.',
      // The line of each agent of a swarm names its parts.
      done: isKnown || areGone || sessions === null || review.swarm?.agents.length ? '' : 'lgtm no longer knows who worked on it.',
    };
    return [why[state] ?? '', left.length && !['done', 'working'].includes(state) ? `The worker left this out: ${left.join('; ')}` : ''].filter(Boolean);
  }

  const cards = parts.map((part, i): PartCard => {
    const workers = workersOf(part);
    return { id: part.id, number: i + 1, name: part.name, state: states[i]!, after: afterOf(part), notes: notesOf(part, states[i]!, workers.length > 0), high: part.risk === 'high', changesDatabase: part.changesDatabase, workers };
  });

  const { needed } = inShort;
  const chatAsks = open && own.some((chat) => chat.state === 'waiting');
  const onNoPart = isTerminals && !parts.some(isBegun);
  return {
    parts: cards,
    arrows: cards.flatMap(({ number, after, state }) => after.map((from) => ({ from, to: number, lit: state === 'working' }))),
    whole: {
      needs: needed.kind ? needed.text : chatAsks ? 'Its chat waits for you in the terminal' : null,
      workers: [
        // On a part it began, it stands there.
        ...agentWorkers(review, now).filter(({ key }) => !(isAtWork && parts.some(isBegun) && key === `agent ${work?.id}`)),
        ...(onNoPart ? [terminalWorker(worker, `Does the step ${work.name}`, path.at(-1)?.go?.from ?? now, now)] : []),
        ...helperWorkers(helpers.whole, now),
      ],
      note: areGone ? `${open ? 'The chat of this task is closed' : 'This task has ended'}, so lgtm no longer knows its helpers.`
        : own.some(({ helpersUnreadable }) => helpersUnreadable) ? 'lgtm can’t read all helpers of this task right now.' : '',
    },
  };
}

const COUNTED: [State, string][] = [['needs', 'needs you'], ['working', 'working'], ['waiting', 'waiting'], ['left', 'not done'], ['unknown', 'not known'], ['done', 'done']];
/** "2 working, 1 done", what matters most first. */
export const countWords = (parts: PartCard[]): string =>
  COUNTED.flatMap(([state, words]) => {
    const n = parts.filter((part) => part.state === state).length;
    return n ? [`${n} ${n > 1 && state === 'needs' ? 'need you' : words}`] : [];
  }).join(', ');

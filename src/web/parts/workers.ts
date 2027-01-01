import { isAgent, workStep } from '../../core/loop.ts';
import type { Helper } from '../../host/host.ts';
import { type HelperState, helperState } from '../agents/helpers.ts';
import type { Review, SessionLine } from '../api.ts';
import { ago, lasted } from '../words.ts';

/** `left`: the worker says it did not do it. `unknown`: the work was handed over, and the worker did not say what is left. */
export type State = 'done' | 'working' | 'waiting' | 'needs' | 'left' | 'unknown';
/** Somebody who works, or worked. `says` is the state in words. */
export type Worker = { key: string; kind: 'terminal' | 'helper' | 'agent'; name: string; about: string; state: State; says: string };
export type SeenHelper = Helper & { now: HelperState };

/** Cut off as on the other pages, so the same work has the same time everywhere. */
const workingFor = (from: number, now: number) => (now - from < 60_000 ? 'Working, just started' : `Working, ${ago(from, now)}`);

/** A helper that another helper started works on the same parts, unless its own mark says something else. */
export function seenHelpers(chat: SessionLine): SeenHelper[] {
  const byId = new Map(chat.helpers.map((helper) => [helper.id, helper]));
  const markOf = ({ mark, parent }: Helper, left = chat.helpers.length): Helper['mark'] => {
    const above = parent !== null && left > 0 ? byId.get(parent) : undefined;
    return mark ?? (above && markOf(above, left - 1));
  };
  return chat.helpers.map((helper) => {
    const mark = markOf(helper);
    return { ...helper, now: helperState(helper, chat), ...(mark && { mark }) };
  });
}

const ORDER: State[] = ['needs', 'working', 'waiting', 'left', 'unknown', 'done'];
const byNeed = (a: Worker, b: Worker) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state);

/** Those who work now come first. */
export const helperWorkers = (helpers: SeenHelper[], now: number): Worker[] =>
  helpers.map(({ id, type, about, now: state, startedAt, heardAt }): Worker => {
    const seen: Record<HelperState, [State, string]> = {
      working: ['working', workingFor(startedAt, now)],
      waiting: ['needs', 'Waits for you'],
      finished: ['done', `Done, took ${lasted(heardAt - startedAt)}`],
      silent: ['waiting', `No sign of life for ${ago(heardAt, now)}`],
      stopped: ['waiting', 'Stopped without an answer'],
    };
    return { key: id, kind: 'helper', name: type, about, state: seen[state][0], says: seen[state][1] };
  }).sort(byNeed);

/** The agents that lgtm started for the steps of the task, each with its last run. */
export function agentWorkers({ loop, path, state, alert }: Pick<Review, 'loop' | 'path' | 'state' | 'alert'>, now: number): Worker[] {
  return loop.filter(isAgent).flatMap(({ id, name, who }): Worker[] => {
    const line = path.findLast(({ go }) => go?.step === id && go.went !== 'sent back' && (go.went !== 'now' || state === 'running'));
    if (!line?.go) return [];
    const { go, why } = line;
    const worker = (state: State, says: string, about: string): Worker[] => [{ key: `agent ${id}`, kind: 'agent', name: who, about, state, says }];
    if (go.went === 'now') {
      if (alert === 'grey') return worker('working', workingFor(go.from, now), `Does the step ${name}`);
      return worker('needs', alert === 'red' ? 'No sign of life' : 'Waits for you', `Does the step ${name}`);
    }
    const took = lasted(go.to - go.from);
    return go.went === 'passed' ? worker('done', `Done, took ${took}`, `${name}: ${why}`) : worker('waiting', `Failed after ${took}`, `${name}: ${why}`);
  });
}

/** Whether your terminal goes on with its step. A question may be about any part, so this never says which one needs you. */
export function terminalState({ question, inShort, waitsForChat }: Pick<Review, 'question' | 'inShort' | 'waitsForChat'>, chat: SessionLine | undefined): 'working' | 'needs' | 'waiting' {
  if (chat?.state === 'waiting' || (question !== null && chat?.state !== 'working')) return 'needs';
  return waitsForChat || inShort.needed.kind === 'look' ? 'waiting' : 'working';
}

/** `to` is now while it is not finished. `agent` does the step in place of your terminal. */
export function terminalWorker(state: 'working' | 'needs' | 'waiting' | 'done', about: string, from: number, to: number, agent?: string): Worker {
  const says = { working: workingFor(from, to), done: `Done, took ${lasted(to - from)}`, needs: 'Waits for you', waiting: 'Not at work now' }[state];
  return { ...(agent ? { key: 'itself', kind: 'agent', name: agent } : { key: 'terminal', kind: 'terminal', name: 'Your terminal' }), about, state, says };
}

/** The step in which the parts are made. */
export const doStep = ({ loop }: Pick<Review, 'loop'>) => loop.find(({ id }) => id === workStep({ adviser: false, steps: loop })?.id);

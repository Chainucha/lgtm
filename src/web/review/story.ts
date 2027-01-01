import { judgesRound, type Step, YOU } from '../../core/loop.ts';
import { modelWords } from '../../core/models.ts';
import type { Go, PathLine } from '../../core/path.ts';
import { roundName, roundTitle } from '../../core/rounds.ts';
import { modelName } from '../agents/agents.ts';
import type { Review } from '../api.ts';
import { ago, timeOf } from '../words.ts';
import type { Chosen } from './useModelChoices.ts';

/** The part of a review that the drawing of its steps needs. */
export type Route = Pick<Review, 'path' | 'loop' | 'state' | 'steps' | 'waits' | 'pausedUntil' | 'rounds'> & Partial<Pick<Review, 'agents'>>;
type Tone = 'text-red' | 'text-amber' | 'text-text' | 'text-dim';

const goesOf = (path: PathLine[]) => path.flatMap(({ go }) => (go ? [go] : []));
const isBad = (go: Go) => go.went === 'failed' || go.went === 'sent back';
const times = (n: number) => (n === 1 ? 'once' : `${n} times`);
const nth = (n: number) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
const nameIn = (loop: Step[], id: string | undefined) => loop.find((step) => step.id === id)?.name ?? '';

/** Why work went back, in one or two short sentences. Empty when all went well at once. */
export function whyAgain({ path, loop }: Pick<Route, 'path' | 'loop'>): string {
  const goes = goesOf(path);
  const reasons = loop.flatMap(({ id, name, who, if_fails }) => {
    const bad = goes.filter((go) => go.step === id && isBad(go));
    if (!bad.length) return [];
    const last = goes.findLastIndex((go) => go.step === id && isBad(go));
    const back = bad.flatMap((go) => ('back' in go && go.back ? [go.back] : [])).at(-1) ?? if_fails ?? id;
    const ranAgain = goes.slice(last + 1).some((go) => go.step === back);
    const what = goes[last]!.went === 'failed' ? `${name} failed` : who === YOU ? 'You asked for changes' : `${name} found something to fix`;
    return [{ what, n: bad.length, back, ranAgain }];
  });
  if (reasons.every(({ n }) => n === 1)) {
    return reasons.map(({ what, back, ranAgain }) => `${what} once${ranAgain ? `, so ${nameIn(loop, back)} ran again` : ''}.`).join(' ');
  }
  const runs = [...new Set(reasons.map(({ back }) => back))].map((id) => `${nameIn(loop, id)} ran ${times(goes.filter((go) => go.step === id).length)}.`);
  return [...reasons.map(({ what, n }) => `${what} ${times(n)}.`), ...runs].join(' ');
}

/** How far a step is. `text` is empty for a step that needs no word: done once, or still to come. */
export function stateOf({ path, loop, state, steps, waits, pausedUntil, agents }: Route, i: number, now: number): { text: string; tone: Tone } {
  const step = loop[i]!;
  const goes = goesOf(path).filter((go) => go.step === step.id);
  if (steps[i]!.state === 'next') return { text: '', tone: 'text-dim' };
  if (steps[i]!.state === 'past') {
    const passed = goes.filter(({ went }) => went === 'passed').length;
    return { text: passed > 1 && step.who !== YOU ? `${nth(passed)} run` : '', tone: 'text-dim' };
  }
  const word = (text: string, tone: Tone = 'text-text') => ({ text, tone });
  switch (state) {
    case 'your-turn':
      return word('Your turn', 'text-amber');
    case 'remarks':
      return word('Your choice', 'text-amber');
    case 'away':
      return word('Waits at origin');
    case 'needs-you':
      return word('Stopped', 'text-red');
    case 'abandoned':
      return word('Abandoned here', 'text-dim');
    case 'queued':
      return word('In the queue');
    case 'ready':
    case 'paused':
      if (agents?.atWork) return word('Now');
      return word(pausedUntil ? `Paused until ${timeOf(pausedUntil, now)}` : waits ? 'Waits' : 'Starts next');
    default: {
      const since = goes.at(-1);
      const long = since && ago(since.from, now);
      return word(long && long !== 'now' ? `Now, ${long}` : 'Now');
    }
  }
}

/** In a loop the rounds are limited, and not the tries of a step that looks at the work. */
const endsRound = ({ loop, rounds }: Pick<Route, 'loop' | 'rounds'>, id: string) => !!rounds && judgesRound({ adviser: false, steps: loop, rounds: rounds.of }, id);

/** The words beside a step: its tries, where a line goes back or when it failed. A run and a try are not the same, so a step without a line stays silent until then. */
export function triesOf({ path, loop, rounds }: Pick<Route, 'path' | 'loop' | 'rounds'>, i: number): string {
  const { id, who, tries, if_fails } = loop[i]!;
  const bad = goesOf(path).filter((go) => go.step === id && isBad(go));
  const last = bad.at(-1);
  if (who === YOU) return last ? `you asked ${times(bad.length)}` : if_fails ? 'if you want changes' : '';
  if (endsRound({ loop, rounds }, id)) return bad.length ? `failed ${times(bad.length)}` : rounds!.of === 'auto' ? 'rounds on auto' : rounds!.of === 1 ? '1 round' : `up to ${rounds!.of} rounds`;
  if (last?.went === 'failed') return `failed ${last.tryNo}\u00a0of\u00a0${tries}`;
  return if_fails ? (tries === 1 ? '1 try' : `${tries} tries`) : '';
}

/** Work really went back over the line of this step. */
export const wentBack = ({ path, loop }: Pick<Route, 'path' | 'loop'>, i: number) => {
  const { id, if_fails } = loop[i]!;
  return goesOf(path).some((go) => go.step === id && 'back' in go && go.back !== null && go.back === if_fails);
};

/** Work was at this step, now or before it went back. */
export const cameTo = ({ path, loop, steps }: Pick<Route, 'path' | 'loop' | 'steps'>, i: number) => steps[i]!.state !== 'next' || goesOf(path).some((go) => go.step === loop[i]!.id);

/** All about one step in words, for whoever doesn't see the drawing. */
export function sayStep(route: Route, i: number, now: number): string {
  const { path, loop, steps } = route;
  const { id, who, tries, if_fails } = loop[i]!;
  const { text } = stateOf(route, i, now);
  // What an agent found is no failed try, and only you decided to fix it.
  const bad = goesOf(path).filter((go) => go.step === id && go.went === (who === YOU ? 'sent back' : 'failed')).length;
  const where = steps[i]!.state === 'past' ? `Done${text && `, ${text}`}` : steps[i]!.state === 'next' ? 'Still to come' : text;
  const again = who === YOU
    ? if_fails && `If you want changes, back to ${nameIn(loop, if_fails)}.`
    : endsRound(route, id) ? `If it fails, back to ${nameIn(loop, if_fails)} for the next round.`
    : `If it fails, ${if_fails ? `back to ${nameIn(loop, if_fails)}` : 'it is tried again'}, ${tries === 1 ? '1 try' : `${tries} tries`}.`;
  return [`Step ${i + 1} of ${steps.length}. ${where}.`, bad && (who === YOU ? `You asked for changes ${times(bad)}.` : `Failed ${times(bad)}.`), again].filter(Boolean).join(' ');
}

const LIST = new Intl.ListFormat('en-GB');
export const namesIn = (steps: Step[]) => LIST.format(steps.map(({ name }) => name));

/** What you have to know beside the choice of a model. Empty when the choice says it all. */
export function modelNote({ auto, yours, now }: Review['models'][number], isPast: boolean): string {
  return [
    now && `It runs now with ${modelWords(now)}. A change counts from the next try.`,
    isPast && 'This step is over. A change counts only when it runs again.',
    yours !== null && `Without your choice: ${modelWords(auto)}.`,
    yours === null && auto.refused && `${auto.refused}.`,
  ].filter(Boolean).join(' ');
}

/** Why your choice is not there. Empty when only the answer got lost, because then the page has it by now. */
export const modelProblem = (chosen: Chosen | undefined, yours: string | null): string =>
  chosen?.problem !== undefined && chosen.model !== yours ? `${chosen.model ?? 'Your change'} was not saved. ${chosen.problem}` : '';

/** The model of a try that is over, and why it is not the one of the planner. The start of a try has it too, but once is enough. */
export const sayModel = ({ go, model }: PathLine): string =>
  model && (go || model.ran) ? [modelWords(model, modelName), model.refused].filter(Boolean).map((part) => `${part}.`).join(' ') : '';

const TIME = /\d{4}-\d\d-\d\dT[\d:.]+Z/g;

/** The first words of a line. A result at a step says how long it took. */
export function sayLine({ go, what }: PathLine, loop: Step[]): string {
  const step = go && loop.find(({ id }) => id === go.step);
  if (!step || step.who === YOU || (go.went !== 'passed' && go.went !== 'failed')) return what.replace(TIME, (time) => timeOf(Date.parse(time)));
  const long = ago(go.from, go.to);
  return [`${step.name} ${go.went}`, go.went === 'failed' && (go.round === undefined ? `try ${go.tryNo} of ${step.tries}` : `round ${go.round}`), long !== 'now' && long].filter(Boolean).join(', ');
}

/** How far a loop is, in one line. */
export function roundsHead({ of, reached, failed }: NonNullable<Review['rounds']>, now: number | null): string {
  if (now !== null) return roundTitle({ number: now, of });
  if (reached !== null) return `The goal was reached in ${roundName({ number: reached, of })}`;
  const last = failed.findLast(({ isOld }) => !isOld);
  return last ? `Stopped after ${roundName({ number: last.number, of })}` : of === 'auto' ? 'Rounds on its own, until the goal is reached' : `Up to ${of} ${of === 1 ? 'round' : 'rounds'} on its own`;
}

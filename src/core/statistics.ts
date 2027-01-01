import { isAgent, isPlanner, landingOf, LGTM, type Loop, makesWork, REVIEWER, workStep, YOU } from './loop.ts';
import { type HistoryRow, type PathLine, pathOf } from './path.ts';
import type { Task } from './task.ts';
import { stretchesOf, untilEnd } from './times.ts';
import type { ChatAtWork } from './tokens.ts';
import { type Tokens, weigh } from './weigh.ts';

/** The kinds of work in a loop, in the order of a usual one. A team can give its steps any name and id, so only who does a step and where it stands say what it is. */
export const KINDS = ['plan', 'do', 'check', 'judge', 'review', 'you', 'together', 'merge', 'other'] as const;
export type Kind = (typeof KINDS)[number];

export function kindOf(loop: Loop, id: string): Kind {
  const step = loop.steps.find((one) => one.id === id);
  // A loop can lose its judge, see `withoutJudge`, and then only the id is left in the history.
  if (!step) return id === 'lgtm:judge' ? 'judge' : 'other';
  if (step.does) return step.does === 'test-together' ? 'together' : step.does;
  if (step.who === YOU) return 'you';
  if (step.who === LGTM) return 'check';
  if (step.who === REVIEWER) return 'review';
  if (makesWork(loop, id)) return isPlanner(loop, id) && workStep(loop)?.id !== id ? 'plan' : 'do';
  // After your yes an agent only looks at the work, whatever its name is.
  return isAgent(step) ? 'review' : 'other';
}

/** These steps make the work. What was wrong with it only a later step says, so their own results are no judgement. */
const MAKERS: Kind[] = ['plan', 'do', 'other'];

/** What one task did in one kind of work. */
export type Work = {
  /** How long all its tries worked, without the waits. Missing when lgtm knows the end of none of them. */
  ms?: number;
  /** The tries that gave a result. */
  tries: number;
  /** Those after which something had to be fixed. Always 0 for a step that makes the work. */
  fixes: number;
  /** Those that gave no result, because a program, the usage limit or you ended them, or because the worker gave up. Nobody judged the work, so they are no failures. */
  cut: number;
  /** Those of `tries` in which a step was done once more. */
  again: number;
  /** Whether the first result was good, in every step of this kind. Missing without any result, and for a step that makes the work. */
  first?: boolean;
};

/** In ms. `check` is your check, and `answer` is all other time in which the task could not go on without you. */
export type Waits = { check: number; answer: number; queue: number; other: number };

/** `lost` is the time of tries of which nobody knows when they stopped. It is in `all` and in none of the other ones. */
export type Done = { works: Partial<Record<Kind, Work>>; waits: Waits; all: number; lost: number; endedAt: number };

/** What a task that ended did, from its history. Time that overlaps counts once, because a step is at work or not, however many agents share it. */
export function doneBy({ loop, state, ...task }: Pick<Task, 'loop' | 'rounds' | 'step' | 'state'>, rows: HistoryRow[]): Done {
  const history = untilEnd(rows);
  const path = pathOf({ loop, state, ...task }, history, '');
  const end = history.at(-1)?.at ?? 0;
  const { lines, stretches } = stretchesOf(loop, history, path, { open: false, stopped: false, asking: false }, end);
  const works: Done['works'] = {};
  const waits: Waits = { check: 0, answer: 0, queue: 0, other: 0 };
  const kinds = new Map(lines.map(({ step }) => [step, kindOf(loop, step)]));
  const workIn = (step: string): Work => (works[kinds.get(step)!] ??= { tries: 0, fixes: 0, cut: 0, again: 0 });
  const seen = new Set<string>();
  const letIn = lines.findIndex(({ kind }) => kind === 'let-in');

  /** The try that runs now, with the time it worked so far. */
  let now: { step: string; ms: number } | null = null;
  /** The first agent of a swarm finished a piece, so the next start belongs to the same try. */
  let isShared = false;
  /** The time so far is known, whatever happens to the try later. */
  const keep = () => {
    if (!now) return;
    const work = workIn(now.step);
    work.ms = (work.ms ?? 0) + now.ms;
    now.ms = 0;
  };
  const cut = (knownTime: boolean, step = now?.step) => {
    if (step === undefined) return;
    if (knownTime) keep();
    workIn(step).cut++;
    now = null;
    isShared = false;
  };

  lines.forEach(({ kind, step }, i) => {
    const { part, from, to } = stretches[i]!;
    if (part === 'you') waits[kinds.get(step) === 'you' ? 'check' : 'answer'] += to - from;
    else if (part === 'waits') waits[i <= letIn ? 'queue' : 'other'] += to - from;
    else if (now) now.ms += to - from;
    switch (kind) {
      case 'started':
        if (now && isShared) return keep();
        // The last start has no end, so nobody knows how long that one worked.
        cut(false);
        now = { step, ms: 0 };
        return;
      case 'own-done':
        isShared = true;
        return;
      case 'passed':
      case 'remarked':
      case 'failed':
      case 'misnamed': {
        const isMaker = MAKERS.includes(kinds.get(step)!);
        if (isMaker && kind === 'failed') return cut(true, step);
        keep();
        now = null;
        isShared = false;
        const work = workIn(step);
        const choice = kind === 'remarked' && lines.slice(i + 1).find((later) => later.kind === 'changes-requested' || later.kind === 'went-on')?.kind;
        const isGood = kind === 'passed' || (kind === 'remarked' && choice !== 'changes-requested');
        work.tries++;
        if (!isGood) work.fixes++;
        if (seen.has(step)) work.again++;
        else if (!isMaker) work.first = isGood && work.first !== false;
        seen.add(step);
        return;
      }
      case 'broke':
        // lgtm can notice this long after it happened, such as after a night with the computer off.
        return cut(false);
      case 'limit-hit':
      case 'overtaken':
      case 'closed':
      case 'changes-requested':
      case 'abandoned':
        return cut(true);
      case 'retried':
        // The other agents of a swarm still work, and your retry only joins their work again. It can also go back to an earlier step.
        if (now && isShared && lines[i + 1]?.step === step) return;
        return cut(true);
    }
  });
  cut(false);

  const looks = path.flatMap(({ go }) => (go && go.went !== 'now' && kinds.get(go.step) === 'you' ? [go.went === 'passed'] : []));
  if (looks.length) works.you = { ms: waits.check, tries: looks.length, fixes: looks.filter((good) => !good).length, cut: 0, again: looks.length - 1, first: looks[0]! };
  const all = end - (history[0]?.at ?? end);
  const known = KINDS.reduce((sum, kind) => sum + (kind === 'you' ? 0 : (works[kind]?.ms ?? 0)), 0) + waits.check + waits.answer + waits.queue + waits.other;
  return { works, waits, all, lost: all - known, endedAt: end };
}

/** The tokens of one step, worker and model. */
export type UsedRow = Tokens & { step: string; who: ChatAtWork['who']; model: string };
export const TOKEN_KINDS = [...KINDS, 'help'] as const;
export type TokenKind = (typeof TOKEN_KINDS)[number];
/** In weighted tokens. */
export type Used = { all: number; kinds: Partial<Record<TokenKind, number>>; models: Map<string, number> };

export function usedBy(loop: Loop, rows: UsedRow[]): Used {
  const used: Used = { all: 0, kinds: {}, models: new Map() };
  for (const row of rows) {
    const weighted = weigh(row.model, row);
    const kind = row.who === 'adviser' ? 'help' : kindOf(loop, row.step);
    used.all += weighted;
    used.kinds[kind] = (used.kinds[kind] ?? 0) + weighted;
    used.models.set(row.model, (used.models.get(row.model) ?? 0) + weighted);
  }
  return used;
}

/** A task that ended. `used` is null when lgtm does not know all of its tokens, and missing when it used none. */
export type Ended = Pick<Task, 'id' | 'project' | 'title' | 'loop' | 'state' | 'contest' | 'testedCommit'> & { done: Done; used?: UsedRow[] | null };

/** Fewer than this many say nothing about what is usual, so each of them stands alone. */
export const FEW = 5;
/** `of` says how many it comes from. `usual` is the middle one of them, because one night of waiting would move the average a lot. */
export type Usual = { of: number } & ({ each: number[] } | { usual: number; most: number });

export function usualOf(values: number[]): Usual {
  const sorted = values.toSorted((a, b) => a - b);
  const of = sorted.length;
  if (of < FEW) return { of, each: sorted };
  return { of, usual: (sorted[Math.floor((of - 1) / 2)]! + sorted[Math.ceil((of - 1) / 2)]!) / 2, most: sorted.at(-1)! };
}

export const PERIODS = [30, 90, null] as const;
/** The last so many days, or null for everything. */
export type Period = (typeof PERIODS)[number];
/** What you chose. A project of null is all of them. */
export type Chosen = { project: string | null; days: Period };

/** What a task waited for. `check` and `answer` are yours. */
export const WAITS = ['check', 'answer', 'queue', 'other'] as const;
/** Between two steps there is always a moment in which nobody works. Below this it was no wait. */
const SHORTEST_WAIT_MS = 60_000;
/** The page shows minutes, so nobody would find less than this missing. */
const SHORTEST_LOST_MS = 60_000;

/** Where the work of a task is that is done. `open` is a pull request that nobody had merged by then, and `hand` is for you to merge. */
export const LANDED = ['merged', 'open', 'nothing', 'hand'] as const;
export type Landed = (typeof LANDED)[number];

function landedOf({ loop, testedCommit }: Pick<Ended, 'loop' | 'testedCommit'>): Landed {
  const landing = landingOf(loop);
  if (!landing) return 'hand';
  if (!testedCommit) return 'nothing';
  return landing.kind === 'pull-request' && landing.then === 'open' ? 'open' : 'merged';
}

/** `again` says how often a step was done once more. `reviews` are those that gave a result, and `fixes` how many of them found something that had to be fixed. `used` is null when nobody knows all of it. */
export type TaskRow = { id: number; project: string; title: string; isDone: boolean; endedAt: number; all: number; yours: number; again: number; reviews: number; fixes: number; used: number | null };
/** `judged` is null for a step that makes the work. `first` are the tasks that passed it the first time, of all `tasks` with a result. */
export type Tries = { kind: Kind; tries: number; cut: number; judged: { tasks: number; fixes: number; first: number } | null };

export type Statistics = {
  chosen: Chosen;
  /** All projects with a task that ended. */
  projects: string[];
  /** Tasks of the chosen projects that did not end yet. */
  open: number;
  /** Task numbers of all projects that have no task any more. */
  gone: number;
  /** `landed` has all that are done. */
  ended: { all: number; done: number; landed: Record<Landed, number>; notPicked: number };
  /** Of the tasks that are done. `yours` is how much of it waited for you. `lost` says how many have a try of which nobody knows when it stopped. */
  time: { all: Usual; yours: Usual; lost: number; works: { kind: Kind; ms: Usual }[]; waits: { what: (typeof WAITS)[number]; ms: Usual }[] };
  /** Of every task that ended. */
  tries: Tries[];
  /** Of every task that ended and has a whole count. `tasks` are all that used tokens. */
  tokens: { tasks: number; all: Usual; kinds: { kind: TokenKind; used: Usual }[]; models: { model: string; used: Usual }[] };
  /** The one that ended last comes first. */
  tasks: TaskRow[];
};

const DAY = 24 * 3_600_000;

export function statisticsOf({ ended, open, gone }: { ended: Ended[]; open: Pick<Task, 'project' | 'contest'>[]; gone: number }, { project, days }: Chosen, now: number): Statistics {
  const isChosen = (task: { project: string }) => project === null || task.project === project;
  // You can pick an attempt long before its own work ends. One that is left alone was never picked.
  const picked = new Set([...ended, ...open].flatMap(({ contest }) => (contest?.picked ? [contest.id] : [])));
  const all = ended.filter(isChosen).map((task) => ({ task, ...task.done }))
    .filter(({ endedAt }) => days === null || endedAt >= now - days * DAY)
    .sort((a, b) => b.endedAt - a.endedAt || b.task.id - a.task.id)
    .map((one) => ({ ...one, used: one.task.used ? usedBy(one.task.loop, one.task.used) : null }));
  const done = all.filter(({ task }) => task.state.kind === 'done');
  const some = <T>(list: T[], value: (one: T) => number | undefined) => list.flatMap((one) => value(one) ?? []);
  const counted = all.flatMap(({ used }) => used ?? []);
  const yoursOf = ({ waits }: Pick<Done, 'waits'>) => waits.check + waits.answer;

  return {
    chosen: { project, days },
    projects: [...new Set(ended.map((task) => task.project))].sort(),
    open: open.filter(isChosen).length,
    gone,
    ended: {
      all: all.length,
      done: done.length,
      landed: Object.fromEntries(LANDED.map((how) => [how, done.filter(({ task }) => landedOf(task) === how).length])) as Record<Landed, number>,
      notPicked: all.filter(({ task: { state, contest } }) => state.kind === 'abandoned' && contest && !contest.alone && picked.has(contest.id)).length,
    },
    time: {
      all: usualOf(done.map((one) => one.all)),
      yours: usualOf(done.map(yoursOf)),
      lost: done.filter(({ lost }) => lost >= SHORTEST_LOST_MS).length,
      works: KINDS.filter((kind) => kind !== 'you').map((kind) => ({ kind, ms: usualOf(some(done, ({ works }) => works[kind]?.ms)) })).filter(({ ms }) => ms.of),
      waits: WAITS.map((what) => ({ what, ms: usualOf(some(done, ({ waits }) => (waits[what] >= (what === 'other' ? SHORTEST_WAIT_MS : 1) ? waits[what] : undefined))) })).filter(({ ms }) => ms.of),
    },
    tries: KINDS.flatMap((kind) => {
      const works = all.flatMap(({ works }) => works[kind] ?? []);
      const sum = (part: 'tries' | 'fixes' | 'cut') => works.reduce((total, work) => total + work[part], 0);
      const count = (first: boolean) => works.filter((work) => work.first === first).length;
      const judged = MAKERS.includes(kind) ? null : { tasks: count(true) + count(false), fixes: sum('fixes'), first: count(true) };
      return works.length ? [{ kind, tries: sum('tries'), cut: sum('cut'), judged }] : [];
    }),
    tokens: {
      tasks: all.filter(({ task }) => task.used !== undefined).length,
      all: usualOf(counted.map((used) => used.all)),
      kinds: TOKEN_KINDS.map((kind) => ({ kind, used: usualOf(some(counted, ({ kinds }) => kinds[kind])) })).filter(({ used }) => used.of),
      // By name, because a token of one model is not worth as much as one of another.
      models: [...new Set(counted.flatMap(({ models }) => [...models.keys()]))].sort().map((model) => ({ model, used: usualOf(some(counted, ({ models }) => models.get(model))) })),
    },
    tasks: all.map(({ task: { id, title, state, ...task }, works, used, ...one }) => ({
      id, title, project: task.project, isDone: state.kind === 'done', endedAt: one.endedAt, all: one.all, yours: yoursOf(one),
      again: KINDS.reduce((sum, kind) => sum + (works[kind]?.again ?? 0), 0),
      reviews: works.review?.tries ?? 0, fixes: works.review?.fixes ?? 0, used: used ? Math.round(used.all) : task.used === null ? null : 0,
    })),
  };
}

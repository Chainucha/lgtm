import { type Landing, wordsFor } from './landing.ts';

export const MAIN = 'main';
export const LGTM = 'lgtm';
export const YOU = 'you';
/** Judges the work of another step, before or after your check. */
export const REVIEWER = 'code-reviewer';
/** Does the work of your chat in a loop, because there nobody may wait for you. */
export const BUILDER = 'builder';
export const MOST_ROUNDS = 20;
/** How many rounds a loop may have. On auto it goes on until the goal is reached, it comes no further, or its limit of tokens stops it. */
export type Rounds = number | 'auto';

export type Step = {
  id: string;
  name: string;
  /** `main` is the terminal where you decide, `lgtm` runs checks, `you` is your review. Any other name is an agent. */
  who: string;
  hands_over: string;
  extra?: string;
  /** What Claude gets for `--model`. Only an agent's step has one, and without it the agent's own file decides. */
  model?: string;
  /** The earlier step to go back to when this one fails. Without it, this step is tried again. */
  if_fails?: string;
  /** How many failed tries stop the task. */
  tries: number;
  /** Only in the steps that `withMerge` and `withJudge` add. Any other step of lgtm runs the checks. */
  does?: 'test-together' | 'merge' | 'judge';
  /** Only in the step `merge`: how the work reaches its target. A task from before lgtm had more ways has none, and is merged here. */
  landing?: Landing;
};

/** `rounds` is how often a loop may try the work before you look. Without it you look after the first try. */
export type Loop = { adviser: boolean; steps: Step[]; rounds?: Rounds };
/** `loop` is how many rounds this team works in. A task of it starts only when its start names the rounds too, or leaves the loop out. */
export type Team = Loop & { name: string; loop?: Rounds };

export const isAgent = (step: Pick<Step, 'who'>) => ![MAIN, LGTM, YOU].includes(step.who);
/** Claude does it, in your chat or in an agent. */
export const usesTokens = (step: Pick<Step, 'who'>) => isAgent(step) || step.who === MAIN;
/** What is kept for a step, by its id. An id such as "constructor" is also the name of something that every object has. */
export const ofStep = <T>(all: Record<string, T> | undefined, id: string): T | undefined => (all && Object.hasOwn(all, id) ? all[id] : undefined);
/** An agent does this step first, so it plans the others. */
export const isPlanner = ({ steps }: Loop, id: string): boolean => steps[0]!.id === id && isAgent(steps[0]!);
/** The steps that the planner can choose a model for: the later ones that an agent does. */
export const planned = ({ steps }: Loop): Step[] => steps.slice(1).filter(isAgent);

/** lgtm checks this step's work next, so the worker says what shows each decision. */
export function isCheckedNext({ steps }: Loop, id: string): boolean {
  const next = steps[steps.findIndex((step) => step.id === id) + 1];
  return next?.who === LGTM && !next.does;
}

/** The step whose result you look at: the last one before your check that makes something, so no check and no code review. */
export const workStep = ({ steps }: Loop): Step | undefined => steps.slice(0, steps.findIndex(({ who }) => who === YOU)).findLast(({ who }) => who !== LGTM && who !== REVIEWER);

/** These steps plan or make the work, so they need what the chat knew that started the task. */
export const makesWork = (loop: Loop, id: string): boolean => isBeforeYou(loop, id) && loop.steps.some((step) => step.id === id && step.who !== LGTM && step.who !== REVIEWER);

/** An agent makes the work in this step, so it commits, says which part it is at, and can ask you. A plan that comes first changes nothing. */
export const isMaker = (loop: Loop, id: string): boolean =>
  makesWork(loop, id) && loop.steps.some((step) => step.id === id && isAgent(step)) && (!isPlanner(loop, id) || workStep(loop)?.id === id);

/** In a loop these steps look at the work of each round before you do. One that fails ends the round. */
export function judgesRound(loop: Loop, id: string): boolean {
  if (loop.rounds === undefined || !isBeforeYou(loop, id)) return false;
  const at = (step: string | undefined) => loop.steps.findIndex((one) => one.id === step);
  return at(id) > at(workStep(loop)?.id);
}

/** Nobody approved anything yet in these steps, so what you will look at can still change. */
export const isBeforeYou = ({ steps }: Loop, id: string): boolean => steps.findIndex((step) => step.id === id) < steps.findIndex(({ who }) => who === YOU);

/** An agent that looks at the work after your yes. What it finds would reach you too late, so it can hold the task. */
export function looksAfterYou({ steps }: Loop, id: string): boolean {
  const at = steps.findIndex((step) => step.id === id);
  return at > steps.findIndex(({ who }) => who === YOU) && isAgent(steps[at]!);
}

/** What happens with the work after your yes. Null means that you merge the branch yourself. */
export function landingOf({ steps }: Loop): Landing | null {
  const merge = steps.find(({ does }) => does === 'merge');
  return merge ? (merge.landing ?? { kind: 'here' }) : null;
}

/** Who makes what you ask for: the step that your check sends the work back to. */
export const changeStep = ({ steps }: Loop): string | undefined => steps.find(({ who }) => who === YOU)?.if_fails;

/** The project decides about these steps and not the team, so no team file has them. Its ids can't hold a colon. */
export function withMerge(loop: Loop, landing: Landing | null = { kind: 'here' }): Loop {
  if (!landing) return loop;
  const changes = changeStep(loop);
  const together: Step = {
    id: 'lgtm:together', name: 'Test together', who: LGTM, does: 'test-together', tries: 2,
    hands_over: 'All checks passed on the newest commit of the branch it merges into, with this work in it', ...(changes !== undefined && { if_fails: changes }),
  };
  const { step, handsOver } = wordsFor(landing);
  const merge: Step = { id: 'lgtm:merge', name: step, who: LGTM, does: 'merge', landing, tries: 2, hands_over: handsOver, if_fails: together.id };
  return { ...loop, steps: [...loop.steps, together, merge] };
}

/** Quick skips the plan, the adviser, code review and everything after your check. */
export function quick(team: Loop): Loop {
  const yours = team.steps.findIndex((step) => step.who === YOU);
  const kept = team.steps.filter((step, i) => i <= yours && step.id !== 'plan' && step.who !== REVIEWER);
  const ids = new Set(kept.map((step) => step.id));
  return {
    adviser: false,
    steps: kept.map(({ if_fails, ...step }) =>
      if_fails !== undefined && ids.has(if_fails) ? { ...step, if_fails } : step,
    ),
  };
}

/** Why a team can't work in a loop, or null when it can. */
export function loopedProblem(team: Loop): string | null {
  const work = workStep(team);
  if (!work) return 'a loop needs a step that does the work before your check';
  const after = team.steps.slice(team.steps.indexOf(work) + 1, team.steps.findIndex(({ who }) => who === YOU));
  return after.some(({ who }) => who === LGTM) ? null : 'a loop needs a step of lgtm between the work and your check, because only its checks can say that the goal is reached';
}

/** An agent does what your chat would do before your check. */
const byBuilder = (steps: Step[]): Step[] => {
  const yours = steps.findIndex(({ who }) => who === YOU);
  return steps.map((step, i) => (i < yours && step.who === MAIN ? { ...step, who: BUILDER } : step));
};

/** In a contest agents do all the work before your check, because your chat would know every attempt. */
export const contested = ({ adviser, steps }: Loop): Loop => ({ adviser, steps: byBuilder(steps) });

/** In a loop agents do all the work before your check, and code review looks at it there, so that lgtm can go round without you. */
export function looped(team: Loop, rounds: Rounds): Loop {
  const work = workStep(team)!.id;
  const review = team.steps.find(({ who }) => who === REVIEWER);
  const rest = team.steps.filter(({ who }) => who !== REVIEWER);
  const yours = rest.findIndex(({ who }) => who === YOU);
  const ordered = byBuilder([...rest.slice(0, yours), ...(review ? [review] : []), ...rest.slice(yours)]);
  const from = ordered.findIndex(({ id }) => id === work);
  const until = ordered.findIndex(({ who }) => who === YOU);
  const ids = new Set(ordered.map(({ id }) => id));
  return {
    adviser: team.adviser,
    rounds,
    steps: ordered.map(({ if_fails, ...step }, i) => {
      if (i > from && i < until) return { ...step, if_fails: work };
      const back = if_fails !== undefined && ids.has(if_fails) ? { if_fails } : {};
      return { ...step, ...back };
    }),
  };
}

/** The step where a fresh agent judges what no test can show. It comes after the checks and before code review. A loop that has it stays as it is. */
export function withJudge(loop: Loop): Loop {
  const { steps } = loop;
  const work = workStep(loop)?.id;
  if (loop.rounds === undefined || work === undefined || steps.some(({ does }) => does === 'judge')) return loop;
  const from = steps.findIndex(({ id }) => id === work);
  const at = steps.findIndex(({ who }, i) => i > from && (who === REVIEWER || who === YOU));
  const step: Step = { id: 'lgtm:judge', name: 'Judge', who: REVIEWER, does: 'judge', tries: 1, if_fails: work, hands_over: 'For each criterion, whether it is met, and what shows it' };
  return { ...loop, steps: steps.toSpliced(at, 0, step) };
}

/** Without the step Judge, when nothing is left for it. A judge that is at work finishes first. */
export const withoutJudge = (loop: Loop, now: string): Loop => ({ ...loop, steps: loop.steps.filter(({ id, does }) => does !== 'judge' || id === now) });

export type Problem = { path: (string | number)[]; message: string };

export function loopProblems({ steps }: Loop): Problem[] {
  const problems: Problem[] = [];
  const yours = steps.flatMap((step, i) => (step.who === YOU ? [i] : []));
  if (yours.length !== 1) {
    problems.push({
      path: yours.length ? ['steps', yours[1]!, 'who'] : ['steps'],
      message: 'a loop needs exactly one step with "who: you"',
    });
  }
  if (yours[0] === 0) problems.push({ path: ['steps', 0], message: 'your step needs work before it to review' });

  steps.forEach((step, i) => {
    const earlier = steps.slice(0, i).map((other) => other.id);
    if (earlier.includes(step.id)) {
      problems.push({ path: ['steps', i, 'id'], message: `another step already has the id "${step.id}"` });
    }
    if (step.if_fails !== undefined && !earlier.includes(step.if_fails)) {
      problems.push({ path: ['steps', i, 'if_fails'], message: `"${step.if_fails}" is not an earlier step` });
    }
    if (step.model !== undefined && !isAgent(step)) {
      problems.push({ path: ['steps', i, 'model'], message: 'only a step that an agent does can have a model' });
    }
  });
  return problems;
}

/** What the page may not save. `loopProblems` leaves out the last rule, because older files that break it must stay readable. */
export function savingProblems(loop: Loop & Pick<Team, 'loop'>): Problem[] {
  const stuck = loop.steps.flatMap((step, i) =>
    step.who === YOU && step.if_fails === undefined
      ? [{ path: ['steps', i, 'if_fails'], message: 'say which step makes the changes you ask for' }]
      : [],
  );
  const problems = [...loopProblems(loop), ...stuck];
  const round = loop.loop === undefined || problems.length ? null : loopedProblem(loop);
  return round === null ? problems : [...problems, { path: ['loop'], message: round }];
}

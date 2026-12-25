export const MAIN = 'main';
export const LGTM = 'lgtm';
export const YOU = 'you';

export type Step = {
  id: string;
  name: string;
  /** `main` is the terminal where you decide, `lgtm` runs checks, `you` is your review. Any other name is an agent. */
  who: string;
  hands_over: string;
  extra?: string;
  /** The earlier step to go back to when this one fails. Without it, this step is tried again. */
  if_fails?: string;
  /** How many failed tries stop the task. */
  tries: number;
};

export type Loop = { adviser: boolean; steps: Step[] };
export type Team = Loop & { name: string };

export const isAgent = (step: Pick<Step, 'who'>) => ![MAIN, LGTM, YOU].includes(step.who);

/** lgtm checks this step's work next, so the worker says what shows each decision. */
export const isCheckedNext = ({ steps }: Loop, id: string) => steps[steps.findIndex((step) => step.id === id) + 1]?.who === LGTM;

/** Quick skips the plan, the adviser and everything after your review. */
export function quick(team: Loop): Loop {
  const yours = team.steps.findIndex((step) => step.who === YOU);
  const kept = team.steps.filter((step, i) => i <= yours && step.id !== 'plan');
  const ids = new Set(kept.map((step) => step.id));
  return {
    adviser: false,
    steps: kept.map(({ if_fails, ...step }) =>
      if_fails !== undefined && ids.has(if_fails) ? { ...step, if_fails } : step,
    ),
  };
}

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
    if (step.who === 'code-reviewer' && i < (yours[0] ?? 0)) {
      problems.push({ path: ['steps', i], message: 'code review must come after your step' });
    }
    if (step.if_fails !== undefined && !earlier.includes(step.if_fails)) {
      problems.push({ path: ['steps', i, 'if_fails'], message: `"${step.if_fails}" is not an earlier step` });
    }
  });
  return problems;
}

/** What the page may not save. `loopProblems` leaves out the last rule, because older files that break it must stay readable. */
export function savingProblems(loop: Loop): Problem[] {
  const stuck = loop.steps.flatMap((step, i) =>
    step.who === YOU && step.if_fails === undefined
      ? [{ path: ['steps', i, 'if_fails'], message: 'say which step makes the changes you ask for' }]
      : [],
  );
  return [...loopProblems(loop), ...stuck];
}

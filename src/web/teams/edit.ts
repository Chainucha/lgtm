import { isAgent, LGTM, type Loop, MAIN, quick, type Rounds, savingProblems, type Step, type Team, YOU } from '../../core/loop.ts';
import { READY_MADE } from '../../core/ready-made.ts';
import type { Role } from '../../server/teams.ts';

export type Mode = 'standard' | 'quick' | 'custom';
export type Field = 'name' | 'who' | 'hands_over' | 'if_fails';
/** `short` stands at the step, `text` under the field. Amber warns, red stops a save. */
export type StepProblem = { step: number; field: Field | null; short: string; text: string; tone: 'red' | 'amber' };

const parts = ({ adviser, steps }: Loop) => JSON.stringify([adviser, steps.map(({ id, name, who, hands_over, extra, model, if_fails, tries }) => [id, name, who, hands_over, extra ?? null, model ?? null, if_fails ?? null, tries])]);
export const sameLoop = (a: Loop, b: Loop) => parts(a) === parts(b);
export const sameTeam = (a: Team, b: Team) => a.name === b.name && a.loop === b.loop && sameLoop(a, b);

/** Which ready-made loop this is. Your own teams have none to go back to. */
export function modeOf(id: string, team: Team): Mode | null {
  const own = READY_MADE[id];
  if (!own) return null;
  return sameLoop(team, own) ? 'standard' : sameLoop(team, quick(own)) ? 'quick' : 'custom';
}
export const withMode = (id: string, team: Team, mode: 'standard' | 'quick'): Team => ({ name: team.name, ...(team.loop !== undefined && { loop: team.loop }), ...(mode === 'quick' ? quick(READY_MADE[id]!) : { adviser: READY_MADE[id]!.adviser, steps: READY_MADE[id]!.steps }) });

/** Null means that its tasks run in no loop. */
export const withLoop = ({ loop: _, ...team }: Team, rounds: Rounds | null): Team => (rounds === null ? team : { ...team, loop: rounds });

export function addStep(team: Team, at: number): { team: Team; id: string } {
  let n = 1;
  while (team.steps.some(({ id }) => id === `step-${n}`)) n++;
  const step: Step = { id: `step-${n}`, name: 'New step', who: MAIN, hands_over: '', tries: 2 };
  return { team: { ...team, steps: team.steps.toSpliced(at, 0, step) }, id: step.id };
}
export const removeStep = (team: Team, id: string): Team => ({ ...team, steps: team.steps.filter((step) => step.id !== id) });
/** A way back that no longer fits stays as it is, so the page can say so. */
export function moveStep(team: Team, from: number, to: number): Team {
  const step = team.steps[from]!;
  return { ...team, steps: team.steps.toSpliced(from, 1).toSpliced(to, 0, step) };
}
/** An empty optional field is left out of the file. */
export function changeStep(team: Team, id: string, change: { [K in keyof Step]?: Step[K] | undefined }): Team {
  return { ...team, steps: team.steps.map((step) => (step.id === id ? (Object.fromEntries(Object.entries({ ...step, ...change }).filter(([, value]) => value !== undefined)) as Step) : step)) };
}

/** The id of a new team is the name of its file. */
export function idFor(name: string, taken: string[]): string {
  const base = name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'team';
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return id;
}

/** The step that makes the change: the one called `do`, or the one right before the checks. */
export const isWork = ({ steps }: Loop, i: number) => steps[i]!.id === 'do' || steps[i + 1]?.who === LGTM;

export function problemsOf(team: Team, roles: Role[]): StepProblem[] {
  const problems: StepProblem[] = [];
  const add = (step: number, field: Field | null, short: string, text: string, tone: 'red' | 'amber' = 'red') => problems.push({ step, field, short, text, tone });
  team.steps.forEach((step, i) => {
    if (!step.name.trim()) add(i, 'name', 'Needs a name', 'Write a name.');
    if (!step.hands_over.trim()) add(i, 'hands_over', 'Say what it hands over', 'Write what the next step gets.');
    if (isAgent(step) && !roles.some(({ name }) => name === step.who)) add(i, 'who', `No agent called "${step.who}"`, 'lgtm finds no file for this agent. The step will stop.', 'amber');
  });
  for (const { path, message } of savingProblems(team)) {
    const [, i, field] = path as [string, number?, Field?];
    const step = i === undefined ? undefined : team.steps[i];
    if (i === undefined || !step) add(0, null, message, message);
    else if (field === 'if_fails' && step.if_fails === undefined) add(i, field, 'Choose who makes the changes', 'Choose which step makes the changes you ask for.');
    else if (field === 'if_fails') {
      const target = team.steps.find(({ id }) => id === step.if_fails);
      add(i, field, 'Choose where it goes back to', target ? `${target.name} now comes after this step. Choose an earlier one.` : 'That step is gone. Choose another one.');
    } else if (step.who === YOU) add(i, null, 'Needs work before it', 'There is nothing to check yet. Move a step in front of it.');
    else add(i, field ?? null, message, message);
  }
  return problems.sort((a, b) => a.step - b.step);
}

/** What happens when a step fails, the way task.ts counts it. */
export function failText(team: Team, step: Step): string {
  const target = team.steps.find(({ id }) => id === step.if_fails);
  const tries = step.tries === 1 ? 'stop and ask you at once' : `stop after ${step.tries} tries`;
  return `${target ? `back to ${target.name}` : 'try again'}, ${tries}`;
}

export type Way = { target: number; sources: number[]; out: number };
/** Steps that go back to the same step share one line. Shorter ways lie inside longer ones. */
export function waysBack({ steps }: Loop): Way[] {
  const byTarget = new Map<number, number[]>();
  steps.forEach((step, i) => {
    const target = steps.findIndex(({ id }) => id === step.if_fails);
    if (target >= 0 && target < i) byTarget.set(target, [...(byTarget.get(target) ?? []), i]);
  });
  return [...byTarget]
    .map(([target, sources]) => ({ target, sources, out: 0 }))
    .sort((a, b) => a.sources.at(-1)! - a.target - (b.sources.at(-1)! - b.target))
    .map((way, out) => ({ ...way, out }));
}

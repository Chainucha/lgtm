import { isAgent, ofStep, type Step } from '../core/loop.ts';
import { modelFor, riskIn, type StepModel } from '../core/models.ts';
import { stepOf, type Task } from '../core/task.ts';
import type { FoundIn } from './found.ts';

type Options = {
  task: (id: number) => Task;
  /** The list in Settings, from the cheapest to the strongest. */
  list: () => string[];
  /** LGTM_MODEL. */
  forced?: string | undefined;
  /** The model in the agent's own file, as Claude finds it for this task. */
  inFile: (task: Task, agent: string) => string | null;
  newestCommit: (task: Task) => Promise<string | null>;
  foundIn: FoundIn;
};

/** `auto` is what the step gets without a choice of yours. */
export type StepChoice = { step: string; auto: StepModel; yours: string | null; now: StepModel | null };

export type StepModels = ReturnType<typeof createModels>;

/** Works out the model of a step when it is needed, so a part that became high risk after the plan counts too. */
export function createModels({ task: read, list, forced, inFile, newestCommit, foundIn }: Options) {
  /** What the parts say is enough. Only a cheap choice of the planner is worth a look at the code. */
  async function riskOf(task: Task, steps: Step[]): Promise<string | null> {
    const known = riskIn(task.parts) ?? (task.plannedRisk ? `in its plan ${task.plannedRisk}` : null);
    const isCheap = steps.some(({ id }) => ![undefined, list().at(-1)].includes(ofStep(task.plannedModels, id)));
    if (known || !isCheap) return known;
    try {
      const commit = await newestCommit(task);
      // The next step works in the folder, so what is not committed yet counts too.
      const [found] = (await Promise.all([commit ? foundIn(task, commit) : [], foundIn(task, null)])).flat();
      return found ? `lgtm found "${found.name}" in the code` : null;
    } catch {
      return 'lgtm could not look for risky changes in the code';
    }
  }

  const choose = (task: Task, step: Step, risk: string | null, yours: Task['yourModels']) =>
    modelFor({ step, forced, yours, planner: task.plannedModels, models: list(), risk, inFile: inFile(task, step.who) });

  return {
    list,

    /** For the step that starts now. */
    async of(id: number): Promise<StepModel> {
      const task = read(id);
      const risk = await riskOf(task, [stepOf(task)]);
      // You may have chosen while Git answered.
      const { yourModels } = read(id);
      return choose(task, stepOf(task), risk, yourModels);
    },

    /** For the page and the command, one for each step that an agent does. */
    async all(task: Task): Promise<StepChoice[]> {
      const steps = task.loop.steps.filter(isAgent);
      const risk = await riskOf(task, steps);
      const { state } = task;
      return steps.map((step) => ({
        step: step.id,
        auto: choose(task, step, risk, {}),
        yours: ofStep(task.yourModels, step.id) ?? null,
        now: state.kind === 'running' && step.id === task.step ? (state.model ?? null) : null,
      }));
    },
  };
}

import { isPlanner, type Loop, MAIN, ofStep, planned, type Step } from './loop.ts';
import type { PartLines } from './parts.ts';
import type { Part } from './task.ts';

/** From the cheapest to the strongest, in the words that Claude takes for its models. The planner chooses from the list in Settings, which starts with these. */
export const FIRST_MODELS = ['haiku', 'sonnet', 'opus'];
/** The names that Claude's models have, whatever the list says. */
export const FAMILIES = [...FIRST_MODELS, 'fable'];

/** One word that stays one word in the command that starts an agent, and never reads as an option. Claude also takes an ending such as "[1m]". */
export const isModelName = (name: string) => /^[a-z0-9][\w.-]{0,99}(\[[a-z0-9]{1,20}\])?$/i.test(name);
export const MODEL_RULE = 'write one word, like opus or claude-opus-5-6';

/** What stands in LGTM_MODEL. A bad name would fail every agent later, and then nobody knows why. */
export function readForced(text: string | undefined): string | undefined {
  if (text && !isModelName(text)) throw new Error(`LGTM_MODEL can't be "${text}": ${MODEL_RULE}`);
  return text || undefined;
}

/** By the id of the step. */
export type Models = Record<string, string>;

/**
 * The model of one try and who chose it. `file` is the agent's own file, and `default` means that nobody chose, so Claude takes its own.
 * `refused` says why lgtm did not take the choice of the planner. `ran` is what Claude called the model that answered.
 */
export type StepModel = ({ by: 'LGTM_MODEL' | 'you' | 'planner' | 'team' | 'file'; name: string } | { by: 'default' }) & { refused?: string; ran?: string };

type Choices = {
  step: Step;
  /** LGTM_MODEL, which tests and demos use. */
  forced?: string | undefined;
  yours?: Models | undefined;
  planner?: Models | undefined;
  /** The list in Settings. */
  models: string[];
  /** What makes this work risky, or null. */
  risk: string | null;
  inFile: string | null;
};

/** Your choice, then the one of the planner, the team and the agent's file. */
export function modelFor({ step, forced, yours, planner, models, risk, inFile }: Choices): StepModel {
  if (forced) return { by: 'LGTM_MODEL', name: forced };
  const own = ofStep(yours, step.id);
  if (own) return { by: 'you', name: own };
  const chosen = ofStep(planner, step.id);
  const refused = chosen === undefined ? null : whyRefused(chosen, models, risk);
  if (chosen !== undefined && !refused) return { by: 'planner', name: chosen };
  const rest: StepModel = step.model ? { by: 'team', name: step.model } : inFile ? { by: 'file', name: inFile } : { by: 'default' };
  return refused ? { ...rest, refused } : rest;
}

function whyRefused(chosen: string, models: string[], risk: string | null): string | null {
  if (!models.includes(chosen)) return `The planner chose ${chosen}, which is no longer on the list in Settings`;
  const strongest = models.at(-1)!;
  return risk && chosen !== strongest ? `The planner chose ${chosen}, but ${risk}. For such work lgtm takes only ${strongest} from the planner` : null;
}

/** What lgtm gives to Claude. It leaves out the agent's own model, because Claude reads that file itself. */
export const givenModel = (model: StepModel): string | undefined => (model.by === 'file' || model.by === 'default' ? undefined : model.name);

const FROM = { LGTM_MODEL: 'from LGTM_MODEL', you: 'your choice', planner: "the planner's choice", team: 'from the team', file: "from the agent's file" };
const hasFamily = (name: string) => name.toLowerCase().split(/[^a-z]+/).some((word) => FAMILIES.includes(word));
/** Once the agent answered, this names the model that really ran. `say` makes a shorter name of it. */
export function modelWords(model: StepModel, say = (name: string) => name): string {
  const ran = model.ran && say(model.ran);
  if (model.by === 'default') return ran ? `${ran}, Claude's own default` : "Claude's own default";
  const fits = model.ran?.includes(model.name.replace(/\[.*\]$/, '').toLowerCase());
  // Claude can answer with another one, for example when the chosen one is not there. But a name such as "best" leaves the choice to Claude.
  const instead = hasFamily(model.name) ? 'in place of' : 'for';
  return `${!ran ? model.name : fits ? ran : `${ran} ${instead} ${model.name}`}, ${FROM[model.by]}`;
}

/** What the parts say about the risk of a task, in words that follow "but". */
export function riskIn(parts: Part[]): string | null {
  const part = parts.find((one) => one.changesDatabase) ?? parts.find((one) => one.risk === 'high');
  return part ? `the part "${part.name}" ${part.changesDatabase ? 'changes the database' : 'is high risk'}` : null;
}

/** The same for a plan that chooses models. When lgtm can't tell the risk, the work counts as risky, so a cheap model never gets it by mistake. */
export const riskOfPlan = ({ parts, unread, doubtful }: Pick<PartLines, 'parts' | 'unread' | 'doubtful'>): string | null =>
  riskIn(parts)
  ?? (unread.length ? "lgtm can't read a PART line, so it can't tell the risk" : null)
  ?? (doubtful.length ? `lgtm can't tell the risk from the line "${doubtful[0]!.slice(0, 100)}"` : null)
  ?? (parts.length ? null : "there is no part, so lgtm can't tell the risk");

/** Reads what the planner wrote after "MODEL:". It is only advice, so a line that does not fit is left out and never stops the plan. */
export function readModels(lines: string[], loop: Loop, models: string[]): { models: Models; leftOut: string[] } {
  const found: Models = {};
  const leftOut: string[] = [];
  const plain = (text: string) => text.replace(/[*_`"']/g, '').trim();
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  for (const line of lines) {
    const [which = '', rest = ''] = line.split('|').map((cell) => cell.trim());
    const word = rest.split(/\s+/).map(plain).find(Boolean);
    const step = loop.steps.find(({ id, name }) => same(plain(which), plain(id)) || same(plain(which), plain(name)));
    const model = models.find((name) => word !== undefined && same(plain(name), word));
    if (!which || !word) leftOut.push(`"${line.slice(0, 100)}" does not name a step and a model`);
    else if (!step) leftOut.push(`There is no step "${which}"`);
    else if (step.who === MAIN) leftOut.push(`${step.name} has the model of your own chat`);
    else if (isPlanner(loop, step.id)) leftOut.push(`${step.name} chooses for the later steps only`);
    else if (!planned(loop).includes(step)) leftOut.push(`No agent does "${step.name}"`);
    else if (!model) leftOut.push(`"${word}" for ${step.name} is not on the list in Settings`);
    else found[step.id] = model;
  }
  return { models: found, leftOut };
}

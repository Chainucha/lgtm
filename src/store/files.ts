import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { LineCounter, parseDocument, stringify } from 'yaml';
import { z } from 'zod';
import type { How, Strategy, Then } from '../core/landing.ts';
import { loopProblems, MOST_ROUNDS, type Problem, type Team } from '../core/loop.ts';
import { FIRST_MODELS, isModelName, MODEL_RULE } from '../core/models.ts';
import { READY_MADE } from '../core/ready-made.ts';

const text = z.string('must be text').trim().min(1, 'must not be empty');
export const id = text.regex(/^[a-z0-9-]+$/, 'use only small letters, numbers and dashes');

const TRIES = 'use a whole number, 1 to 5';
const ROUNDS = `use a whole number, 1 to ${MOST_ROUNDS}, or auto`;
const WHOLE = 'use a whole number, 1 or more';
const ABOVE_0 = 'use a number above 0';
const wholeNumber = z.int(WHOLE).min(1, WHOLE);
const TOKENS = 'use a whole number of tokens, from 100000 to 1000000';
/** Claude takes no smaller size, and no conversation is longer. */
const compactAt = z.int(TOKENS).min(100_000, TOKENS).max(1_000_000, TOKENS);
const WEIGHTED = 'use a whole number of tokens, from 100000 to 1000000000';
/** In weighted tokens. A smaller number is most likely meant in millions. */
export const tokenLimit = z.int(WEIGHTED).min(100_000, WEIGHTED).max(1_000_000_000, WEIGHTED);
const minutes = z.number(ABOVE_0).positive(ABOVE_0);
export const modelName = text.refine(isModelName, MODEL_RULE);
const stepFile = z.strictObject({
  id,
  name: text,
  who: text,
  hands_over: text,
  extra: text.optional(),
  model: modelName.optional(),
  if_fails: id.optional(),
  tries: z.int(TRIES).min(1, TRIES).max(5, TRIES).default(2),
});
export const teamFile = z.strictObject({
  name: text,
  adviser: z.boolean().default(true),
  /** How many rounds the tasks of this team work in. Without it they run in no loop. */
  loop: z.union([z.int(ROUNDS).min(1, ROUNDS).max(MOST_ROUNDS, ROUNDS), z.literal('auto')], ROUNDS).optional(),
  steps: z.array(stepFile, 'needs at least one step').min(1, 'needs at least one step'),
});
/** `once` means that only lgtm runs all of it, in the Check step. */
const checkFile = z.strictObject({ name: text, run: text, minutes: minutes.default(10), once: z.boolean().optional() });
/** A small program of the project that agents use before they write their own. */
const scriptFile = z.strictObject({ name: text, run: text, for: text });
export const namedOnce = (all: { name: string }[]) => new Set(all.map(({ name }) => name)).size === all.length;
const isPattern = (value: string) => {
  try {
    return !!new RegExp(value);
  } catch {
    return false;
  }
};
const riskyFile = z.strictObject({
  name: text,
  files: z.array(text.regex(/^(?!\.?\/)[^\\]*[^\\/]$/, 'write it from the top of the project, like db/** or src/proxy.ts'), 'needs at least one file').min(1, 'needs at least one file'),
  lines: text.refine(isPattern, 'is not a pattern that lgtm can read').optional(),
  database: z.boolean().default(false),
});
const siteFile = z.strictObject({ run: text, address: z.url({ protocol: /^https?$/, error: 'write a whole address, like http://localhost:3000' }) });
/** What a project can set for itself. When its file leaves one out, the value of the general settings counts. */
const shared = {
  team: id,
  /**
   * How your approved work reaches the main branch. "lgtm": lgtm merges it on this computer. "hand": you merge it yourself.
   * "push": lgtm merges it here and pushes main to origin. "pull-request": lgtm opens one on GitHub. "branch": lgtm pushes only the branch.
   */
  merge: z.enum(['lgtm', 'push', 'pull-request', 'branch', 'hand'] satisfies Strategy[]),
  /** Counts only with "pull-request". `then` is what ends the task, and `how` is for a merge that lgtm does on GitHub after its checks. */
  pull_request: z.strictObject({ then: z.enum(['you', 'checks', 'open'] satisfies Then[]).optional(), how: z.enum(['merge', 'squash', 'rebase'] satisfies How[]).optional() }),
  /** "leave" is the safe choice, because .env files often hold the keys of the real site. */
  env_files: z.enum(['leave', 'copy']),
  open_tasks_per_project: wholeNumber,
  silent_minutes: minutes,
};
export const SHARED = Object.keys(shared) as (keyof typeof shared)[];
export const projectFile = z.strictObject({
  name: text,
  folder: text,
  checks: z.array(checkFile).default([]),
  site: siteFile.optional(),
  scripts: z.array(scriptFile).refine(namedOnce, 'two of them have the same name').optional(),
  /** Changes that need a yes of their own, whatever the plan says. This file is outside the project, so no task can change it. */
  risky: z.array(riskyFile).refine(namedOnce, 'two of them have the same name').optional(),
  ...z.object(shared).partial().shape,
});
export const settingsFile = z.strictObject({
  agents_at_once: wholeNumber.default(2),
  /** The models that the planner can choose from for the other steps, from the cheapest to the strongest. You choose from them too, on the page of a task. */
  models: z.array(modelName).min(1, 'needs at least one model').refine((all) => new Set(all).size === all.length, 'the same model is there twice').default(FIRST_MODELS),
  /** The size in tokens at which the agents of lgtm sum up their conversation. Without it Claude decides. */
  compact_at: compactAt.optional(),
  /** How many weighted tokens each task may use before lgtm stops it and asks you. Without it there is no limit. */
  token_limit: tokenLimit.optional(),
  team: shared.team.default('build'),
  merge: shared.merge.default('lgtm'),
  pull_request: z.strictObject({ then: shared.pull_request.shape.then.unwrap().default('you'), how: shared.pull_request.shape.how.unwrap().default('merge') }).prefault({}),
  env_files: shared.env_files.default('leave'),
  open_tasks_per_project: shared.open_tasks_per_project.default(3),
  silent_minutes: shared.silent_minutes.default(10),
  /** The folder with the wiki's index.md. lgtm only reads it. */
  wiki: text.optional(),
  /** The adviser reads ended tasks by itself once this many wait. Without it, only when you ask. */
  lessons_after: wholeNumber.optional(),
  /** Lets your own Tailscale account in from your other devices. `tailscale serve` must pass the requests on. */
  tailscale: z.boolean().default(false),
});

export type Check = z.infer<typeof checkFile>;
export type Site = z.infer<typeof siteFile>;
export type Settings = z.infer<typeof settingsFile>;
/** What the file of a project says. */
export type ProjectFile = z.infer<typeof projectFile>;
/** What counts for a project: its own values, and the general ones for the rest. */
export type Project = ProjectFile & Pick<Settings, (typeof SHARED)[number]>;
export const withGeneral = (own: ProjectFile, { team, merge, pull_request, env_files, open_tasks_per_project, silent_minutes }: Settings): Project =>
  ({ team, merge, env_files, open_tasks_per_project, silent_minutes, ...own, pull_request: { ...pull_request, ...own.pull_request } });

export class FileMistake extends Error {}

function parseYaml<T>(file: string, content: string, schema: z.ZodType<T>, check: (value: T) => Problem[] = () => []): T {
  const lines = new LineCounter();
  const doc = parseDocument(content, { lineCounter: lines });
  if (doc.errors[0]) {
    throw new FileMistake(`${file}, line ${lines.linePos(doc.errors[0].pos[0]).line}: ${doc.errors[0].message.split('\n')[0]}`);
  }

  const lineOf = (path: PropertyKey[]): number => {
    for (let end = path.length; end >= 0; end--) {
      const node = doc.getIn(path.slice(0, end), true) as { range?: [number, number, number] } | undefined;
      if (node?.range) return lines.linePos(node.range[0]).line;
    }
    return 1;
  };
  const fail = (problems: { path: PropertyKey[]; message: string }[]): never => {
    throw new FileMistake(
      problems.map(({ path, message }) => `${file}, line ${lineOf(path)}: ${path.length ? `${path.at(-1)?.toString()}: ` : ''}${message}`).join('\n'),
    );
  };

  let value: unknown;
  try {
    value = doc.toJS();
  } catch (error) {
    throw new FileMistake(`${file}: ${(error as Error).message}`);
  }
  const parsed = schema.safeParse(value ?? {});
  if (!parsed.success) return fail(parsed.error.issues);
  const problems = check(parsed.data);
  return problems.length ? fail(problems) : parsed.data;
}

/** Writes the ready-made teams that are missing and leaves the ones you edited alone. */
export function addReadyMadeTeams(home: string): void {
  mkdirSync(join(home, 'teams'), { recursive: true });
  for (const [name, team] of Object.entries(READY_MADE)) {
    try {
      writeFileSync(join(home, 'teams', `${name}.yaml`), stringify(team), { flag: 'wx' });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
}

export const parseTeam = (file: string, content: string): Team => parseYaml(file, content, teamFile, loopProblems);
export const parseProject = (file: string, content: string): ProjectFile => parseYaml(file, content, projectFile);
export const parseSettings = (file: string, content: string): Settings => parseYaml(file, content, settingsFile);

export function readTeam(home: string, team: string): Team {
  const file = join(home, 'teams', `${id.parse(team)}.yaml`);
  return parseTeam(file, readFileSync(file, 'utf8'));
}

const projectFolder = (home: string) => join(home, 'projects');
export const projectPath = (home: string, id: string) => join(projectFolder(home), `${id}.yaml`);
export function projectIds(home: string): string[] {
  mkdirSync(projectFolder(home), { recursive: true });
  return readdirSync(projectFolder(home)).filter((file) => file.endsWith('.yaml')).map((file) => basename(file, '.yaml'));
}
function readProject(home: string, id: string, general: Settings): Project {
  const file = projectPath(home, id);
  return withGeneral(parseProject(file, readFileSync(file, 'utf8')), general);
}

export const readProjects = (home: string, general = readSettings(home)): Record<string, Project> => Object.fromEntries(projectIds(home).map((id) => [id, readProject(home, id, general)]));

/** Leaves out the files with a mistake, so that one of them doesn't stop the other projects. */
export function readableProjects(home: string, general = readSettings(home)): Record<string, Project> {
  return Object.fromEntries(projectIds(home).flatMap((id) => {
    try {
      return [[id, readProject(home, id, general)]];
    } catch (error) {
      if (error instanceof FileMistake) return [];
      throw error;
    }
  }));
}

/** Null when there is no such project. A mistake in its file is told. */
export const findProject = (home: string, id: string, general = readSettings(home)): Project | null => (projectIds(home).includes(id) ? readProject(home, id, general) : null);

/** Adds a project the first time a task starts in its folder. It has no values of its own yet for what General says. */
export function addProject(home: string, folder: string, suggested: Pick<ProjectFile, 'checks' | 'site'>, general = readSettings(home)): { id: string; project: Project } {
  const known = readProjects(home, general);
  const base = basename(folder).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
  let id = base;
  for (let n = 2; known[id]; n++) id = `${base}-${n}`;
  const own: ProjectFile = { name: basename(folder), folder, ...suggested };
  writeFileSync(projectPath(home, id), stringify(own), { flag: 'wx' });
  return { id, project: withGeneral(own, general) };
}

export const settingsPath = (home: string) => join(home, 'settings.yaml');
export const defaultSettings = (): Settings => settingsFile.parse({});

export function readSettings(home: string): Settings {
  const file = settingsPath(home);
  try {
    return parseSettings(file, readFileSync(file, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return defaultSettings();
    throw error;
  }
}

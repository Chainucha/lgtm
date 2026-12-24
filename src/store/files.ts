import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { LineCounter, parseDocument, stringify } from 'yaml';
import { z } from 'zod';
import { loopProblems, type Problem, type Team } from '../core/loop.ts';
import { READY_MADE } from '../core/ready-made.ts';

const text = z.string().trim().min(1, 'must not be empty');
const id = text.regex(/^[a-z0-9-]+$/, 'use only small letters, numbers and dashes');

const stepFile = z.strictObject({
  id,
  name: text,
  who: text,
  hands_over: text,
  extra: text.optional(),
  if_fails: id.optional(),
  tries: z.int().min(1).max(5).default(2),
});
const teamFile = z.strictObject({
  name: text,
  adviser: z.boolean().default(true),
  steps: z.array(stepFile).min(1, 'needs at least one step'),
});
const checkFile = z.strictObject({ name: text, run: text, minutes: z.number().positive().default(10) });
const siteFile = z.strictObject({ run: text, address: z.url({ protocol: /^https?$/ }) });
const projectFile = z.strictObject({
  name: text,
  folder: text,
  team: id,
  checks: z.array(checkFile).default([]),
  site: siteFile.optional(),
  /** "leave" is the safe choice, because .env files often hold the keys of the real site. */
  env_files: z.enum(['leave', 'copy']).default('leave'),
});
const settingsFile = z.strictObject({
  agents_at_once: z.int().min(1).default(2),
  open_tasks_per_project: z.int().min(1).default(3),
  silent_minutes: z.number().positive().default(10),
});

export type Check = z.infer<typeof checkFile>;
export type Site = z.infer<typeof siteFile>;
export type Project = z.infer<typeof projectFile>;
export type Settings = z.infer<typeof settingsFile>;

export class FileMistake extends Error {}

function readYaml<T>(file: string, schema: z.ZodType<T>, check: (value: T) => Problem[] = () => []): T {
  const lines = new LineCounter();
  const doc = parseDocument(readFileSync(file, 'utf8'), { lineCounter: lines });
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

  const parsed = schema.safeParse(doc.toJS() ?? {});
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

export const readTeam = (home: string, team: string): Team =>
  readYaml(join(home, 'teams', `${id.parse(team)}.yaml`), teamFile, loopProblems);

export function readProjects(home: string): Record<string, Project> {
  const folder = join(home, 'projects');
  mkdirSync(folder, { recursive: true });
  return Object.fromEntries(
    readdirSync(folder)
      .filter((file) => file.endsWith('.yaml'))
      .map((file) => [basename(file, '.yaml'), readYaml(join(folder, file), projectFile)]),
  );
}

/** Adds a project the first time a task starts in its folder. */
export function addProject(home: string, folder: string, suggested: Pick<Project, 'checks' | 'site' | 'env_files'>): { id: string; project: Project } {
  const known = readProjects(home);
  const base = basename(folder).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'project';
  let id = base;
  for (let n = 2; known[id]; n++) id = `${base}-${n}`;
  const project: Project = { name: basename(folder), folder, team: 'build', ...suggested };
  writeFileSync(join(home, 'projects', `${id}.yaml`), stringify(project), { flag: 'wx' });
  return { id, project };
}

export function readSettings(home: string): Settings {
  try {
    return readYaml(join(home, 'settings.yaml'), settingsFile);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return settingsFile.parse({});
    throw error;
  }
}

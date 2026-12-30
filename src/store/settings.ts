import { existsSync, readFileSync, statSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { stringify } from 'yaml';
import type { z } from 'zod';
import { withValue } from './change-yaml.ts';
import { defaultSettings, FileMistake, parseProject, parseSettings, type ProjectFile, projectFile, projectIds, projectPath, readSettings, type Settings, settingsFile, settingsPath } from './files.ts';
import { create, FileChanged, readUnchanged, replace, versionOf, WrongValues } from './whole-file.ts';

/** Refuses a change by an error. Both values are checked already. */
type Rule<T> = (before: T, after: T) => void;

function checked<T>(schema: z.ZodType<T>, input: unknown): T {
  const read = schema.safeParse(input);
  if (!read.success) throw new WrongValues(read.error.issues);
  return read.data;
}

export function readGeneralFile(home: string) {
  const file = settingsPath(home);
  let version: string | null = null;
  try {
    const content = readFileSync(file, 'utf8');
    version = versionOf(content);
    return { version, settings: parseSettings(file, content), problem: null };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return { version, settings: defaultSettings(), problem: null };
    return { version, settings: null, problem: (error as Error).message };
  }
}

export function readProjectFile(home: string, id: string) {
  const file = projectPath(home, id);
  let version = '';
  try {
    const content = readFileSync(file, 'utf8');
    version = versionOf(content);
    return { id, version, project: parseProject(file, content), problem: null };
  } catch (error) {
    return { id, version, project: null, problem: (error as Error).message };
  }
}

export const readProjectFiles = (home: string) => projectIds(home).sort().map((id) => readProjectFile(home, id));

/** `version` is null while there is no file. `input` comes from outside and is checked here. */
export function saveGeneral(home: string, version: string | null, input: unknown, allow: Rule<Settings>): void {
  const file = settingsPath(home);
  const settings = checked(settingsFile, input);
  if (version === null) {
    const defaults = defaultSettings();
    allow(defaults, settings);
    const own = Object.entries(settings).filter(([key, value]) => !isDeepStrictEqual(value, defaults[key as keyof Settings]));
    if (own.length || existsSync(file)) create(file, stringify(Object.fromEntries(own)));
    return;
  }
  const content = readUnchanged(file, version);
  allow(parseSettings(file, content), settings);
  replace(file, content, withValue(file, content, settings, { schema: settingsFile, parse: parseSettings }));
}

export function saveProject(home: string, id: string, version: string, input: unknown, allow: Rule<ProjectFile>): void {
  // The id comes from an address. Only the name of a file that is there leads to a file.
  if (!projectIds(home).includes(id)) throw new FileChanged(`There is no project "${id}" any more. Load the page again`);
  const file = projectPath(home, id);
  const project = checked(projectFile, input);
  const content = readUnchanged(file, version);
  allow(parseProject(file, content), project);
  replace(file, content, withValue(file, content, project, { schema: projectFile, parse: parseProject }));
}

/** The general settings as the file says them now. They are asked for many times a second, so the file is read only after it changed. */
export function followSettings(home: string) {
  const file = settingsPath(home);
  let seen: string | null = null;
  let last: Settings | null = null;
  let mistake: unknown = null;

  function look(): void {
    let stamp: string | null = null;
    try {
      const found = statSync(file, { throwIfNoEntry: false });
      stamp = found ? `${found.mtimeMs} ${found.size}` : 'no file';
      if (stamp === seen) return;
      last = readSettings(home);
      [seen, mistake] = [stamp, null];
    } catch (error) {
      // Another program can keep the file busy for a moment. Then the next question looks again.
      seen = error instanceof FileMistake ? stamp : null;
      mistake = error;
    }
  }

  return {
    /** While the file has a mistake these are the last good ones. Without any it throws the mistake. */
    now(): Settings {
      look();
      if (!last) throw mistake;
      return last;
    },
    /** It decides who gets in, so a mistake in the file closes it. */
    tailscale(): boolean {
      look();
      return mistake === null && !!last?.tailscale;
    },
  };
}

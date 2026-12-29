import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { basename, join } from 'node:path';
import { stringify } from 'yaml';
import { savingProblems, type Team } from '../core/loop.ts';
import { READY_MADE } from '../core/ready-made.ts';
import { withValue } from './change-yaml.ts';
import { FileMistake, id as idRule, parseTeam, teamFile } from './files.ts';
import { create, readUnchanged, replace, versionOf, WrongValues } from './whole-file.ts';

/** `version` names what the file says now. A save must give it back, so it never replaces words it has not seen. */
export type TeamFile = { id: string; version: string } & ({ team: Team; problem: null } | { team: null; problem: string });

export const isReadyMade = (id: string) => Object.hasOwn(READY_MADE, id);

const newId = idRule.max(60, 'use at most 60 characters');

/** The only way from an id to a file here. */
function fileOf(home: string, id: string): string {
  const checked = newId.safeParse(id);
  if (!checked.success || checked.data !== id) throw new WrongValues([{ path: ['id'], message: 'use only small letters, numbers and dashes, at most 60' }]);
  return join(home, 'teams', `${id}.yaml`);
}

export function readTeamFiles(home: string): TeamFile[] {
  const folder = join(home, 'teams');
  mkdirSync(folder, { recursive: true });
  return readdirSync(folder).filter((name) => name.endsWith('.yaml')).sort().map((name) => {
    const [id, file] = [basename(name, '.yaml'), join(folder, name)];
    let version = '';
    try {
      const content = readFileSync(file, 'utf8');
      version = versionOf(content);
      if (!idRule.safeParse(id).success) throw new FileMistake(`${file}: the name of a team file can have only small letters, numbers and dashes`);
      return { id, version, team: parseTeam(file, content), problem: null };
    } catch (error) {
      return { id, version, team: null, problem: (error as Error).message };
    }
  });
}

function checkTeam(input: unknown): Team {
  const read = teamFile.safeParse(input);
  if (!read.success) throw new WrongValues(read.error.issues);
  const problems = savingProblems(read.data);
  if (problems.length) throw new WrongValues(problems);
  return read.data;
}

/** `version` is null for a new team. `input` comes from outside and is checked here. */
export function saveTeam(home: string, id: string, version: string | null, input: unknown): void {
  const file = fileOf(home, id);
  const team = checkTeam(input);
  if (version === null) return create(file, stringify(team));
  const before = readUnchanged(file, version);
  replace(file, before, withValue(file, before, team, { schema: teamFile, parse: parseTeam }));
}

/** Writes the ready-made file again, without the words you added to it. `version` is null when the file is gone. */
export function resetTeam(home: string, id: string, version: string | null): void {
  const file = fileOf(home, id);
  if (!isReadyMade(id)) throw new FileMistake(`"${id}" is not a ready-made team, so there is nothing to go back to`);
  const team = READY_MADE[id]!;
  if (version === null) return create(file, stringify(team));
  replace(file, readUnchanged(file, version), stringify(team));
}

export function removeTeam(home: string, id: string): void {
  const file = fileOf(home, id);
  if (isReadyMade(id)) throw new FileMistake('A ready-made team stays. You can bring back how it was');
  rmSync(file, { force: true });
}

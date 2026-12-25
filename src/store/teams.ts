import { createHash, randomUUID } from 'node:crypto';
import { linkSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { stringify } from 'yaml';
import { type Problem, savingProblems, type Team } from '../core/loop.ts';
import { READY_MADE } from '../core/ready-made.ts';
import { FileMistake, id as idRule, parseTeam, teamFile } from './files.ts';
import { withTeam } from './team-yaml.ts';

/** `version` names what the file says now. A save must give it back, so it never replaces words it has not seen. */
export type TeamFile = { id: string; version: string } & ({ team: Team; problem: null } | { team: null; problem: string });

/** The file is not the one the page read. */
export class FileChanged extends FileMistake {}

export class BrokenTeam extends Error {
  readonly problems: Problem[];
  constructor(problems: { path: PropertyKey[]; message: string }[]) {
    super(problems.map(({ message }) => message).join('\n'));
    this.problems = problems.map(({ path, message }) => ({ path: path.map((part) => (typeof part === 'symbol' ? String(part) : part)), message }));
  }
}

export const isReadyMade = (id: string) => Object.hasOwn(READY_MADE, id);

const newId = idRule.max(60, 'use at most 60 characters');
const versionOf = (content: string) => createHash('sha256').update(content).digest('hex');
const codeOf = (error: unknown) => (error as NodeJS.ErrnoException).code ?? '';

/** The only way from an id to a file here. */
function fileOf(home: string, id: string): string {
  const checked = newId.safeParse(id);
  if (!checked.success || checked.data !== id) throw new BrokenTeam([{ path: ['id'], message: 'use only small letters, numbers and dashes, at most 60' }]);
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
  if (!read.success) throw new BrokenTeam(read.error.issues);
  const problems = savingProblems(read.data);
  if (problems.length) throw new BrokenTeam(problems);
  return read.data;
}

function readUnchanged(file: string, version: string): string {
  let content: string;
  try {
    content = readFileSync(file, 'utf8');
  } catch (error) {
    if (codeOf(error) !== 'ENOENT') throw error;
    throw new FileChanged("This team's file is gone. Load the page again");
  }
  if (versionOf(content) !== version) throw new FileChanged("This team's file changed after the page read it. Load the page again, so nothing in it is lost");
  return content;
}

/** Writes the whole text under another name first. A crash leaves the old file or the new one, never a half one. */
function write(file: string, content: string, putInPlace: (whole: string, file: string) => void): void {
  const whole = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(whole, content, { flag: 'wx', flush: true });
    putInPlace(whole, file);
  } catch (error) {
    if (codeOf(error) === 'EEXIST') throw new FileChanged('There is already a team with this id. Load the page again');
    if (['EPERM', 'EACCES', 'EBUSY'].includes(codeOf(error))) throw new FileMistake(`Another program keeps ${file} busy. Close it there and save again`);
    throw error;
  } finally {
    rmSync(whole, { force: true });
  }
}

/** Unlike a rename, a link fails when the file exists. */
const create = (file: string, team: Team) => write(file, stringify(team), linkSync);

/** `version` is null for a new team. `input` comes from outside and is checked here. */
export function saveTeam(home: string, id: string, version: string | null, input: unknown): void {
  const file = fileOf(home, id);
  const team = checkTeam(input);
  if (version === null) return create(file, team);
  const before = readUnchanged(file, version);
  const after = withTeam(file, before, team);
  if (after !== before) write(file, after, renameSync);
}

/** Writes the ready-made file again, without the words you added to it. `version` is null when the file is gone. */
export function resetTeam(home: string, id: string, version: string | null): void {
  const file = fileOf(home, id);
  if (!isReadyMade(id)) throw new FileMistake(`"${id}" is not a ready-made team, so there is nothing to go back to`);
  const team = READY_MADE[id]!;
  if (version === null) return create(file, team);
  readUnchanged(file, version);
  write(file, stringify(team), renameSync);
}

export function removeTeam(home: string, id: string): void {
  const file = fileOf(home, id);
  if (isReadyMade(id)) throw new FileMistake('A ready-made team stays. You can bring back how it was');
  rmSync(file, { force: true });
}

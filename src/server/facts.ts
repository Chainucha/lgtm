import { homedir, userInfo } from 'node:os';
import { basename } from 'node:path';
import { publicFailure } from '../core/public-failure.ts';
import type { Evidence } from '../core/proof.ts';
import type { Task } from '../core/task.ts';
import { publicPackages } from './versions.ts';

/** All that a researcher hears about a failure. `failure` is empty when nothing in it can be looked up outside. */
export type Facts = { failure: string; versions: string[] };
export type FactsOf = (task: Pick<Task, 'project' | 'place'>, evidence: Pick<Evidence, 'checks'> | null) => Facts;

/** Without a name for the user nobody could take it out of the output. */
function userNames(): string[] {
  const home = basename(homedir());
  try {
    return [home, userInfo().username];
  } catch {
    return [home];
  }
}

export function createFacts(projectOf: (id: string) => { name: string; folder: string }, namesOfUser = userNames): FactsOf {
  return ({ project: id, place }, evidence) => {
    const broken = evidence?.checks.filter(({ ok }) => !ok) ?? [];
    if (!broken.length) return { failure: '', versions: [] };
    const { name, folder } = projectOf(id);
    const packages = publicPackages(place.folder);
    const names = [...namesOfUser(), id, name, basename(folder), ...(packages.project ? [packages.project] : [])];
    const failure = broken.flatMap(({ end, tests }) => {
      const said = publicFailure(end, { names, isPublic: packages.isPublic });
      return said ? [`A ${tests?.names?.length ? 'test' : 'check'} of the project failed.\n${said}`] : [];
    }).join('\n\n');
    return { failure, versions: packages.named(failure) };
  };
}

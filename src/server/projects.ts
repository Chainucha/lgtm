import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { suggestChecks } from '../checks/suggest.ts';
import { NotAllowed, type Task } from '../core/task.ts';
import { projectFolderOf, samePath } from '../folders/copy.ts';
import { findEnvFiles } from '../folders/env-files.ts';
import { addProject, findProject, type Project, readableProjects, readProjects } from '../store/files.ts';
import { readSecrets } from '../store/secrets.ts';

const LOOK_AGAIN_MS = 60_000;

export function createProjects(home: string, openTasks: () => Task[]) {
  const envFiles = new Map<string, { files: string[]; at: number }>();

  // Finding the files takes long in a big project, reading them does not.
  function envFilesIn(folder: string): string[] {
    const known = envFiles.get(folder);
    if (known && Date.now() - known.at < LOOK_AGAIN_MS) return known.files;
    const files = findEnvFiles(folder);
    envFiles.set(folder, { files, at: Date.now() });
    return files;
  }

  function get(id: string): Project {
    const project = findProject(home, id);
    if (!project) throw new NotAllowed(`There is no project "${id}" any more`);
    return project;
  }

  return {
    get,
    all: () => readableProjects(home),

    /** The secrets of any folder, also one that lgtm has no project for. It looks only at the top, because this runs often. */
    secretsIn(folder: string): string[] {
      try {
        return readSecrets(readdirSync(folder).filter((name) => /^\.env/.test(name) && name !== '.env.example').map((name) => join(folder, name)));
      } catch {
        return [];
      }
    },

    secretsOf(id: string): string[] {
      const copies = openTasks().flatMap((task) => (task.project === id && task.place.kind === 'copy' && task.placeReady ? [task.place.folder] : []));
      return readSecrets([get(id).folder, ...copies].flatMap(envFilesIn));
    },

    async find(cwd: string) {
      const folder = await projectFolderOf(cwd);
      if (!folder) throw new NotAllowed(`${cwd} is not in a Git project. Go to the project or give --project folder`);
      const known = Object.entries(readableProjects(home)).find(([, project]) => samePath(project.folder, folder));
      if (known) return { id: known[0], project: known[1], isNew: false };
      // A file with a mistake may be the one for this folder, so this tells the mistake instead of adding a second one.
      readProjects(home);
      return { ...addProject(home, folder, suggestChecks(folder)), isNew: true };
    },
  };
}

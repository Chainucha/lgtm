import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { suggestChecks } from '../checks/suggest.ts';
import { lanesOf, NotAllowed, type Task } from '../core/task.ts';
import { projectFolderOf, samePath } from '../folders/copy.ts';
import { findEnvFiles } from '../folders/env-files.ts';
import { addProject, findProject, type Project, projectPath, readableProjects, readProjects, type Settings } from '../store/files.ts';
import { readSecrets } from '../store/secrets.ts';
import { readProjectFile } from '../store/settings.ts';

const LOOK_AGAIN_MS = 60_000;

/** `general` counts for what the file of a project leaves out. */
export function createProjects(home: string, openTasks: () => Task[], general: () => Settings) {
  const envFiles = new Map<string, { files: string[]; at: number }>();
  const silent = new Map<string, { stamp: string; own: number | null }>();

  // Finding the files takes long in a big project, reading them does not.
  function envFilesIn(folder: string): string[] {
    const known = envFiles.get(folder);
    if (known && Date.now() - known.at < LOOK_AGAIN_MS) return known.files;
    const files = findEnvFiles(folder);
    envFiles.set(folder, { files, at: Date.now() });
    return files;
  }

  function get(id: string): Project {
    const project = findProject(home, id, general());
    if (!project) throw new NotAllowed(`There is no project "${id}" any more`);
    return project;
  }

  return {
    get,
    all: () => readableProjects(home, general()),

    /** Asked for every task each time the page looks, so the file is read only after it changed. A project that is gone or has a mistake follows General. */
    silentMinutes(id: string): number {
      const found = statSync(projectPath(home, id), { throwIfNoEntry: false });
      const stamp = found ? `${found.mtimeMs} ${found.size}` : '';
      let known = silent.get(id);
      if (known?.stamp !== stamp) {
        const { version, project } = readProjectFile(home, id);
        // Another program can keep the file busy for a moment. Then the next question looks again.
        if (version || !found) {
          known = { stamp, own: project?.silent_minutes ?? null };
          silent.set(id, known);
        }
      }
      return known?.own ?? general().silent_minutes;
    },

    /** The secrets of any folder, also one that lgtm has no project for. It looks only at the top, because this runs often. */
    secretsIn(folder: string): string[] {
      try {
        return readSecrets(readdirSync(folder).filter((name) => /^\.env/.test(name) && name !== '.env.example').map((name) => join(folder, name)));
      } catch {
        return [];
      }
    },

    secretsOf(id: string): string[] {
      const copies = openTasks().flatMap((task) => (task.project === id ? lanesOf(task) : [])).flatMap(({ place, placeReady }) => (place.kind === 'copy' && placeReady ? [place.folder] : []));
      return readSecrets([get(id).folder, ...copies].flatMap(envFilesIn));
    },

    async find(cwd: string) {
      const folder = await projectFolderOf(cwd);
      if (!folder) throw new NotAllowed(`${cwd} is not in a Git project. Go to the project or give --project folder`);
      const known = Object.entries(readableProjects(home, general())).find(([, project]) => samePath(project.folder, folder));
      if (known) return { id: known[0], project: known[1], isNew: false };
      // A file with a mistake may be the one for this folder, so this tells the mistake instead of adding a second one.
      readProjects(home, general());
      return { ...addProject(home, folder, suggestChecks(folder), general()), isNew: true };
    },
  };
}

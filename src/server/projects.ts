import { NotAllowed, type Task } from '../core/task.ts';
import { projectFolderOf, samePath } from '../folders/copy.ts';
import { findEnvFiles } from '../folders/env-files.ts';
import { addProject, readProjects } from '../store/files.ts';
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

  function folderOf(id: string): string {
    const project = readProjects(home)[id];
    if (!project) throw new NotAllowed(`There is no project "${id}" any more`);
    return project.folder;
  }

  return {
    folderOf,

    secretsOf(id: string): string[] {
      const copies = openTasks().flatMap((task) => (task.project === id && task.place.kind === 'copy' && task.placeReady ? [task.place.folder] : []));
      return readSecrets([folderOf(id), ...copies].flatMap(envFilesIn));
    },

    async find(cwd: string) {
      const folder = await projectFolderOf(cwd);
      if (!folder) throw new NotAllowed(`${cwd} is not in a Git project. Go to the project or give --project folder`);
      const known = Object.entries(readProjects(home)).find(([, project]) => samePath(project.folder, folder));
      if (known) return { id: known[0], project: known[1], isNew: false };
      return { ...addProject(home, folder), isNew: true };
    },
  };
}

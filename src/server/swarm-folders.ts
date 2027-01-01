import { branchOf, type Place } from '../core/place.ts';
import type { Task } from '../core/task.ts';
import { installPackages, makeCopy } from '../folders/copy.ts';
import { endCopy, filesBetween, has, joinWork } from '../folders/merge.ts';
import type { SwarmFolders } from './swarm.ts';

type Options = {
  projectOf: (project: string) => { folder: string; env_files: 'leave' | 'copy'; checks: unknown[] };
  placeFor: (task: { id: number; projectFolder: string; agent: number }, also: { place: Place }[]) => Promise<Place>;
  /** Waits for the commands before it, because "lgtm start" chooses a folder and ports too. */
  oneAtATime: <T>(work: () => Promise<T>) => Promise<T>;
};

/** The real folders and branches of the agents of a swarm. */
export function createSwarmFolders({ projectOf, placeFor, oneAtATime }: Options): SwarmFolders {
  return {
    hasChecks: ({ project }) => projectOf(project).checks.length > 0,
    choosePlaces: ({ id, project }: Task, numbers, use) => oneAtATime(async () => {
      const places: { place: Place }[] = [];
      for (const agent of numbers) places.push({ place: await placeFor({ id, projectFolder: projectOf(project).folder, agent }, places) });
      use(places.map(({ place }) => place));
    }),
    makeCopy: async ({ project }, place, from) => {
      const { folder, env_files } = projectOf(project);
      if (place.kind === 'copy') await makeCopy(folder, place, env_files, async () => from);
    },
    changedFiles: filesBetween,
    join: async ({ id, place }, tip, message) => {
      const joined = await joinWork(place.folder, branchOf(id), tip, message);
      // Another agent can have added packages, and it installed them only in its own copy.
      if (joined.state === 'joined') {
        await installPackages(place.folder).catch((error) => {
          throw new Error(`The branches are together, but the packages of the joined work could not be installed. ${(error as Error).message}`);
        });
      }
      return joined;
    },
    has: ({ id, place }, commit) => has(place.folder, `refs/heads/${branchOf(id)}`, commit),
    clean: async ({ id, project }, { place }) => (place.kind === 'copy' ? endCopy(projectOf(project).folder, place, branchOf(id)) : null),
  };
}

import { taskOn } from '../core/place.ts';
import { NotAllowed, type Task } from '../core/task.ts';
import { branchesOf, gitPlaceOf, namedFiles, samePath, sureMain, uncommittedIn } from '../folders/copy.ts';
import { lastSeen } from '../folders/origin.ts';

/** Nobody has started so many tasks. A branch with a larger number is not from lgtm, and the next task would get an even larger one, up to where numbers end. */
const LARGEST_NUMBER = 1_000_000;

export type From = {
  /** The branch that the task starts from and merges into. */
  into: string;
  /** Null when nothing in the project says which branch is the main one. */
  main: string | null;
  /** Files of the folder that are in no commit, so the task does not have them. */
  leaves: string[];
  /** The largest number that a branch of a task has in this project, or 0. An absurd one does not count. */
  numbered: number;
};

type Options = { task: (id: number) => Task; folderOf: (project: string) => string };

/** Looks at the folder where a task is started, and changes nothing. It refuses what the task could not begin with. */
export function createStartFrom({ task, folderOf }: Options) {
  /** The branch in this folder that a task can merge into. Without one it is the main branch. */
  function branchIn({ project, branch }: { project: string; branch: string }): string | undefined {
    const id = taskOn(branch);
    if (id === null) return branch || undefined;
    // The branch of a task ends with that task, so work on top of it goes where that one goes.
    try {
      const other = task(id);
      if (samePath(folderOf(other.project), project)) return other.target;
    } catch (error) {
      if (!(error instanceof NotAllowed)) throw error;
    }
    throw new NotAllowed(`Nothing started. This folder is on ${branch}, the branch of a task that lgtm does not know in this project. Say where the work goes with --into name`);
  }

  return async function startFrom(folder: string, { into, leave }: { into?: string; leave: boolean }): Promise<From> {
    const here = await gitPlaceOf(folder);
    if (!here) throw new NotAllowed(`${folder} is not in a Git project. Go to the project or give --project folder`);
    if (into !== undefined && taskOn(into) !== null) throw new NotAllowed(`Nothing started. ${into} is the branch of a task, and it ends with that task. Say the branch where the work goes in the end`);

    const { top, project } = here;
    const main = await sureMain(project);
    const name = into ?? branchIn(here) ?? main;
    if (name === null) throw new NotAllowed('Nothing started. No branch is open in this folder, and nothing in the project says which branch is the main one. Say where the work goes with --into name');
    const branches = await branchesOf(project);
    // A main branch that nobody named can be at origin only.
    if (!branches.includes(name) && !(into === undefined && name === main && (await lastSeen(project, name)))) {
      const others = branches.filter((branch) => taskOn(branch) === null);
      throw new NotAllowed(`Nothing started. There is no branch "${name}" with a commit on this computer. ${others.length ? `Say another one with --into name: ${namedFiles(others)}` : 'Commit something first'}`);
    }

    const leaves = await uncommittedIn(top);
    if (leaves.length && !leave) {
      throw new NotAllowed(`Nothing started. ${top} has changes that are in no commit, and the task would begin without them: ${namedFiles(leaves)}. Commit them first, or add --leave to start without them`);
    }
    return { into: name, main, leaves, numbered: Math.max(0, ...branches.map((branch) => taskOn(branch) ?? 0).filter((number) => number <= LARGEST_NUMBER)) };
  };
}

export type StartFrom = ReturnType<typeof createStartFrom>;

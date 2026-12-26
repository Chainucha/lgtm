import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { git, gitSays, installPackages } from '../folders/copy.ts';
import { picturesCopy, removeEnvFiles } from '../folders/merge.ts';
import { answers, freePort, type Picture, takePictures, withSite } from './pictures.ts';

/** What stands in the way when something from an earlier time still runs in the copy. The work of the task is not the reason then. */
const LOCKED = /\b(EBUSY|EPERM|EACCES|ENOTEMPTY)\b|being used by another process|already running/i;
const LONGEST_NOTE = 2_000;

/** `before` never fails anything. Its `note` says why there is no picture, or what is odd about it. */
export type Before = { pictures: string[]; note: string; cutOff?: true };
/** `before` is null when nobody asked for an older commit. */
export type BeforeAndNow = { path: string; before: Before | null; now: Picture };

type Work = {
  /** The main folder of the project. The pictures are taken in a copy next to it. */
  project: string;
  /** The command that starts the site, with `{port}`. */
  run: string;
  base: string | null;
  now: string;
  /** Pages of the site, such as `/shop`. */
  paths: string[];
  proofFolder: string;
  envFiles: 'leave' | 'copy';
  signal: AbortSignal;
};

/** A page that answers with an error is no picture of how it was. */
function beforeOf({ status = 0, files, note, cutOff }: Picture, proofFolder: string): Before {
  if (status < 400) return { pictures: files, note, ...(cutOff && { cutOff }) };
  for (const file of files) rmSync(join(proofFolder, file));
  return { pictures: [], note: status === 404 ? 'This page is new' : note };
}

/**
 * Pictures of the same pages at two commits, one after the other in the same clean copy. Both think it is the time of the older commit,
 * so a date on the page is no difference. The notes can hold output of the site, so remove secrets from them before you keep them.
 */
export async function beforeAndNow({ project, run, base, now, paths, proofFolder, envFiles, signal }: Work): Promise<BeforeAndNow[]> {
  const pages = [...new Set(paths)];
  if (!pages.length) return [];
  const timeOf = (commit: string) => ['show', '-s', '--format=%cI', `${commit}^{commit}`];
  const time = new Date((base && (await gitSays(project, ...timeOf(base)))) || (await git(project, ...timeOf(now))));

  const failed = (error: Error): Picture[] => {
    signal.throwIfAborted();
    return pages.map(() => ({ ok: false, note: error.message.slice(0, LONGEST_NOTE), files: [] }));
  };
  async function take(name: 'before' | 'now', commit: string): Promise<Picture[]> {
    signal.throwIfAborted();
    const folder = await picturesCopy(project, commit, envFiles);
    // The address of the site that runs here. It is still there when lgtm itself stopped before it could close the site.
    const running = join(await git(folder, 'rev-parse', '--absolute-git-dir'), 'lgtm-site');
    const left = existsSync(running) && readFileSync(running, 'utf8');
    if (left && (await answers(left, signal))) throw new Error(`A site from an earlier time still runs in ${folder}, on ${left}. Close it first`);
    try {
      await installPackages(folder);
      // An install script of the project can bring the keys back.
      if (envFiles === 'leave') await removeEnvFiles(folder);
      const address = `http://localhost:${await freePort()}`;
      writeFileSync(running, address);
      const work = () => takePictures(pages.map((path) => new URL(path, address).href), name, proofFolder, signal, time);
      return await withSite({ run, address, folder, signal, env: { SITE_TIME: time.toISOString() } }, work);
    } catch (error) {
      signal.throwIfAborted();
      if (LOCKED.test((error as Error).message)) throw error;
      return failed(error as Error);
    } finally {
      rmSync(running, { force: true });
    }
  }

  const older = base && (await take('before', base).catch(failed));
  const newer = await take('now', now);
  signal.throwIfAborted();
  return pages.map((path, i) => ({ path, before: older ? beforeOf(older[i]!, proofFolder) : null, now: newer[i]! }));
}

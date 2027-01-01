import { type Dirent, lstatSync, readdirSync, realpathSync, rmdirSync, statSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { samePath } from './copy.ts';

/** How many files, and how much they take. */
export type Files = { files: number; bytes: number };
type Found = { path: string; bytes: number; isPicture: boolean };
/** All that is in a folder, without going through a link. `links` are the links in it, which nobody opens. */
type Look = { files: Found[]; folders: string[]; links: string[] };

/** The names that lgtm gives its pictures. They stand in `proof/<task>/<run>/`. */
const PICTURE = /^[a-z0-9-]+\.png$/;
const RUN = /^\d+$/;
export const NOTHING: Files = { files: 0, bytes: 0 };
const isGone = (error: unknown) => (error as NodeJS.ErrnoException).code === 'ENOENT';
const sizeOf = (path: string) => lstatSync(path, { throwIfNoEntry: false })?.size ?? 0;
const sum = (files: Found[]): Files => files.reduce((all, { bytes }) => ({ files: all.files + 1, bytes: all.bytes + bytes }), NOTHING);

/**
 * The folder with the logs and pictures of all tasks, and the only place where lgtm deletes files. Each path is made from the number of a task.
 * A link, or a junction on Windows, can lead anywhere, so nothing here ever goes through one.
 */
export function createProofFiles(home: string) {
  const proof = join(home, 'proof');

  /** Null when there is no such folder. It throws when the real place of the folder is another one, because then something on the way to it is a link. */
  function folderOf(task?: number): string | null {
    if (task !== undefined && !(Number.isSafeInteger(task) && task > 0)) throw new Error(`"${task}" is not the number of a task`);
    const steps = ['proof', ...(task === undefined ? [] : [String(task)])];
    const folder = join(home, ...steps);
    let real: string;
    try {
      real = realpathSync.native(folder);
    } catch (error) {
      if (isGone(error)) return null;
      throw error;
    }
    if (!samePath(real, join(realpathSync.native(home), ...steps))) throw new Error(`${folder} is a link to ${real}. lgtm deletes nothing through a link`);
    return statSync(real).isDirectory() ? folder : null;
  }

  function lookIn(folder: string, run?: string, depth = 0): Look {
    const look: Look = { files: [], folders: [], links: [] };
    let entries: Dirent[];
    try {
      entries = readdirSync(folder, { withFileTypes: true });
    } catch (error) {
      if (isGone(error)) return look;
      throw error;
    }
    for (const entry of entries) {
      const path = join(folder, entry.name);
      if (entry.isFile()) look.files.push({ path, bytes: sizeOf(path), isPicture: depth === 1 && RUN.test(run!) && PICTURE.test(entry.name) });
      else if (!entry.isDirectory()) look.links.push(path);
      else {
        const inner = lookIn(path, entry.name, depth + 1);
        look.files.push(...inner.files);
        look.folders.push(...inner.folders, path);
        look.links.push(...inner.links);
      }
    }
    return look;
  }

  const lookAt = (task: number): Look => {
    const folder = folderOf(task);
    return folder === null ? { files: [], folders: [], links: [] } : lookIn(folder);
  };
  const picturesIn = ({ files }: Look) => files.filter(({ isPicture }) => isPicture);

  /** Deletes files one by one, by their own paths. True when all of them are gone. */
  function unlinkAll(files: Found[]): boolean {
    let all = true;
    for (const { path } of files) {
      try {
        unlinkSync(path);
      } catch (error) {
        // Another program can keep a file busy. It goes another time.
        if (!isGone(error)) all = false;
      }
    }
    return all;
  }

  return {
    /** The pictures and the other files of one task. */
    of(task: number): { pictures: Files; other: Files } {
      const look = lookAt(task);
      return { pictures: sum(picturesIn(look)), other: sum(look.files.filter(({ isPicture }) => !isPicture)) };
    },

    /** The same for all tasks. A link counts for nothing. */
    all(): { pictures: Files; other: Files } {
      const all = { pictures: NOTHING, other: NOTHING };
      let entries: Dirent[];
      try {
        entries = readdirSync(proof, { withFileTypes: true });
      } catch (error) {
        if (isGone(error)) return all;
        throw error;
      }
      const add = (a: Files, b: Files): Files => ({ files: a.files + b.files, bytes: a.bytes + b.bytes });
      for (const entry of entries) {
        if (!entry.isDirectory()) continue;
        const { files } = lookIn(join(proof, entry.name));
        all.pictures = add(all.pictures, sum(files.filter(({ isPicture }) => isPicture)));
        all.other = add(all.other, sum(files.filter(({ isPicture }) => !isPicture)));
      }
      return all;
    },

    /** Why the whole folder of a task can't be deleted, or null when it can. */
    problem(task: number): string | null {
      try {
        const [link] = lookAt(task).links;
        return link === undefined ? null : `${link} is a link to another place. lgtm deletes nothing through a link, so take it away yourself first`;
      } catch (error) {
        return (error as Error).message;
      }
    },

    /** True when all pictures of the task are gone. Its logs stay. */
    deletePictures: (task: number): boolean => unlinkAll(picturesIn(lookAt(task))),

    /** True when the folder is gone. With a link in it nothing is deleted. */
    deleteAll(task: number): boolean {
      const folder = folderOf(task);
      if (folder === null) return true;
      const { files, folders, links } = lookIn(folder);
      if (links.length || !unlinkAll(files)) return false;
      try {
        // The inner ones stand first, and this fails for one that is not empty.
        for (const empty of [...folders, folder]) rmdirSync(empty);
        return true;
      } catch {
        return false;
      }
    },
  };
}

export type ProofFiles = ReturnType<typeof createProofFiles>;

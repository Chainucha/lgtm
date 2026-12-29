import { createHash, randomUUID } from 'node:crypto';
import { linkSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import type { Problem } from '../core/loop.ts';
import { FileMistake } from './files.ts';

/** The file is not the one the page read. */
export class FileChanged extends FileMistake {}

/** What the page wants to save breaks a rule. Each problem names its field. */
export class WrongValues extends Error {
  readonly problems: Problem[];
  constructor(problems: { path: PropertyKey[]; message: string }[]) {
    super(problems.map(({ message }) => message).join('\n'));
    this.problems = problems.map(({ path, message }) => ({ path: path.map((part) => (typeof part === 'symbol' ? String(part) : part)), message }));
  }
}

export const versionOf = (content: string) => createHash('sha256').update(content).digest('hex');
const codeOf = (error: unknown) => (error as NodeJS.ErrnoException).code ?? '';

export function readUnchanged(file: string, version: string): string {
  let content: string;
  try {
    content = readFileSync(file, 'utf8');
  } catch (error) {
    if (codeOf(error) !== 'ENOENT') throw error;
    throw new FileChanged(`${basename(file)} is gone. Load the page again`);
  }
  if (versionOf(content) !== version) throw new FileChanged(`${basename(file)} changed after the page read it. Load the page again, so nothing in it is lost`);
  return content;
}

/** Writes the whole text under another name first. A crash leaves the old file or the new one, never a half one. */
function write(file: string, content: string, putInPlace: (whole: string, file: string) => void): void {
  const whole = `${file}.${randomUUID()}.tmp`;
  try {
    writeFileSync(whole, content, { flag: 'wx', flush: true });
    putInPlace(whole, file);
  } catch (error) {
    if (codeOf(error) === 'EEXIST') throw new FileChanged(`There is already a ${basename(file)}. Load the page again`);
    if (['EPERM', 'EACCES', 'EBUSY'].includes(codeOf(error))) throw new FileMistake(`Another program keeps ${file} busy. Close it there and save again`);
    throw error;
  } finally {
    rmSync(whole, { force: true });
  }
}

/** Unlike a rename, a link fails when the file exists. */
export const create = (file: string, content: string) => write(file, content, linkSync);

export function replace(file: string, before: string, after: string): void {
  if (after !== before) write(file, after, renameSync);
}

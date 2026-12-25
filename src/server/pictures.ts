import { closeSync, openSync, readFileSync, readSync } from 'node:fs';
import { join } from 'node:path';

/** One picture lgtm took. The size keeps the page from jumping while it loads. */
export type Picture = { size: 'phone' | 'desktop'; src: string; width: number; height: number };

/** How large it stands on a page. A sharp picture has two dots for each pixel. The width and height stand at a fixed place at the start of every PNG file. */
function sizeOf(file: string): { width: number; height: number } | null {
  let open: number;
  try {
    open = openSync(file, 'r');
  } catch {
    return null;
  }
  try {
    const start = Buffer.alloc(24);
    if (readSync(open, start, 0, 24, 0) < 24) return null;
    const dots = file.endsWith('-2x.png') ? 2 : 1;
    return { width: start.readUInt32BE(16) / dots, height: start.readUInt32BE(20) / dots };
  } finally {
    closeSync(open);
  }
}

export function readPictures(proofFolder: string, task: number, run: number, files: string[]): Picture[] {
  return files.flatMap((file) => {
    const size = sizeOf(join(proofFolder, String(task), String(run), file));
    return size ? [{ size: file.includes('phone') ? ('phone' as const) : ('desktop' as const), src: `/proof/${task}/${run}/${file}`, ...size }] : [];
  });
}

export const sameFiles = (one: string, other: string) => {
  try {
    return readFileSync(one).equals(readFileSync(other));
  } catch {
    return false;
  }
};

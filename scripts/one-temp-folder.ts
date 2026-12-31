import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const NAME = 'lgtm-tests-';
const DAY_MS = 24 * 3_600_000;
/** Windows reads the first two, and the others the last one. */
const PLACES = ['TEMP', 'TMP', 'TMPDIR'];

/** Windows can hold a file for a moment after its test ended. What stays now goes with a later run. */
function remove(folder: string): void {
  try {
    rmSync(folder, { recursive: true, force: true, maxRetries: 3, retryDelay: 200 });
  } catch (error) {
    console.warn(`Not removed: ${folder}. ${(error as Error).message}`);
  }
}

/** The name of the folder holds the process of its run. In watch mode a run can wait for days and change nothing. */
function isRunning(folder: string): boolean {
  const pid = Number(/^\d+(?=-)/.exec(folder.slice(NAME.length))?.[0]);
  if (!pid) return false;
  try {
    return process.kill(pid, 0);
  } catch (error) {
    // Somebody else's process, so it runs.
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** The tests make thousands of folders in each run. All of them land in one, and it goes away when the run ends. */
export default function setup(): () => void {
  const temp = tmpdir();
  // A run that was cut off could not remove its own. A young one can belong to a run beside this one.
  for (const name of readdirSync(temp).filter((one) => one.startsWith(NAME))) {
    const age = Date.now() - (statSync(join(temp, name), { throwIfNoEntry: false })?.mtimeMs ?? Date.now());
    if (age > DAY_MS && !isRunning(name)) remove(join(temp, name));
  }
  const folder = mkdtempSync(join(temp, `${NAME}${process.pid}-`));
  const before = PLACES.map((name) => [name, process.env[name]] as const);
  // The tests start after this and get them too.
  for (const name of PLACES) process.env[name] = folder;
  return () => {
    // In watch mode the next run starts in this same process.
    for (const [name, value] of before) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
    remove(folder);
  };
}

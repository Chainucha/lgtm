import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ORCA = process.platform === 'win32' ? 'orca.exe' : 'orca';

export async function openTab(url: string): Promise<void> {
  await run(ORCA, ['tab', 'create', '--url', url, '--focus', '--json'], { timeout: 15_000 });
}

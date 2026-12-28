import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { lgtmIsRunning } from '../address.ts';
import { fillEnvironment } from './environment.ts';

/** The same as `npm start`, for a program that starts lgtm: it opens no tab. */
export async function serve(): Promise<void> {
  if (await lgtmIsRunning()) return console.log('lgtm is already running.');
  const root = join(import.meta.dirname, '../..');
  process.chdir(root);
  if (process.platform === 'win32') fillEnvironment();
  execFileSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'error'], { stdio: 'inherit', windowsHide: true });
  await import('../server/main.ts');
}

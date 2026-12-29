import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { demoFolder, demoPort } from './demo.ts';
import { seed } from './seed.ts';

/** Builds lgtm and serves it with made-up work in every state: `node scripts/demo/serve.ts 4543`. */
const root = join(import.meta.dirname, '../..');

function stop(why: string): never {
  console.error(why);
  process.exit(1);
}
function readPort(): number {
  try {
    return demoPort(process.argv[2]);
  } catch (error) {
    return stop((error as Error).message);
  }
}
const port = readPort();

const demo = demoFolder(port);
rmSync(demo, { recursive: true, force: true });
const { home, code, claude } = await seed(demo);
// In the main folder your real lgtm serves the usual build folder, so the demo has its own.
const web = join(demo, 'web');
execFileSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', web, '--logLevel', 'error'], { cwd: root, stdio: 'inherit' });

const server: ChildProcess = spawn(process.execPath, ['--import', pathToFileURL(join(import.meta.dirname, 'hooks.ts')).href, join(root, 'src/server/main.ts')], {
  cwd: root,
  stdio: ['ignore', 'inherit', 'inherit'],
  env: { ...process.env, LGTM_HOME: home, LGTM_WEB: web, LGTM_PORT: String(port), CLAUDE_CONFIG_DIR: claude, DEMO_CODE: code },
});
server.on('exit', (exit) => process.exit(exit ?? 0));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.kill());

// The server writes the token when it starts, which takes long on a busy computer.
const token = join(home, 'token');
while (!existsSync(token) || !readFileSync(token, 'utf8').trim()) await sleep(200);
console.log(`Open http://lgtm.localhost:${port}/?token=${readFileSync(token, 'utf8').trim()}`);

import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { seed } from './seed.ts';

/** Builds lgtm and serves it with made-up work in every state: `node scripts/demo/serve.ts 4543`. */
const LIVE_PORT = 4517;
const port = Number(process.argv[2]);
const root = join(import.meta.dirname, '../..');

function stop(why: string): never {
  console.error(why);
  process.exit(1);
}
if (!Number.isInteger(port) || port < 1024) stop('Say which port, for example: node scripts/demo/serve.ts 4543');
if (port === LIVE_PORT) stop(`Port ${LIVE_PORT} belongs to your real lgtm.`);
// A worktree has a file named .git. The main folder has a folder, and building there replaces the page your real lgtm serves.
if (statSync(join(root, '.git')).isDirectory()) stop('This is the main folder, where your real lgtm runs. Use the demo in a worktree.');

const demo = join(tmpdir(), `lgtm-demo-${port}`);
rmSync(demo, { recursive: true, force: true });
const { home, code, claude } = await seed(demo);
execFileSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'warn'], { cwd: root, stdio: 'inherit' });

const server: ChildProcess = spawn(process.execPath, ['--import', pathToFileURL(join(import.meta.dirname, 'hooks.ts')).href, join(root, 'src/server/main.ts')], {
  cwd: root,
  stdio: ['ignore', 'inherit', 'inherit'],
  env: { ...process.env, LGTM_HOME: home, LGTM_PORT: String(port), CLAUDE_CONFIG_DIR: claude, DEMO_CODE: code },
});
server.on('exit', (exit) => process.exit(exit ?? 0));
for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => server.kill());

// The server writes the token when it starts, which takes long on a busy computer.
const token = join(home, 'token');
while (!existsSync(token) || !readFileSync(token, 'utf8').trim()) await sleep(200);
console.log(`Open http://lgtm.localhost:${port}/?token=${readFileSync(token, 'utf8').trim()}`);

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { createServer, request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { freePort } from '../../src/checks/pictures.ts';
import { sameClock } from './fixed-clock.ts';

/**
 * Serves the demo of lgtm to a browser without a token, for pictures: `node <this file> 4600`.
 * Run it in a copy of lgtm at any commit that has the demo. It starts the demo of that copy, and passes every request on with the demo's token.
 */
const DEMO = 'scripts/demo/serve.ts';
const port = Number(process.argv[2]);

function stop(why: string): never {
  console.error(why);
  process.exit(1);
}
if (!Number.isInteger(port) || port < 1024 || port === 4517) stop('Say which port, for example: node scripts/sites/lgtm.ts 4600');
if (!existsSync(DEMO)) stop(`This commit of lgtm has no ${DEMO}, so there is nothing to take a picture of`);

let token = '';
const inner = await freePort();
const demoHost = `lgtm.localhost:${inner}`;

// It listens before the demo runs, so that a port in use stops it early. Until the demo is ready it answers nothing, like a site that still starts.
const server = createServer((asked, answer) => {
  if (!token) return void asked.destroy();
  const { origin, ...headers } = asked.headers;
  const passed = request(
    { host: '127.0.0.1', port: inner, path: asked.url, method: asked.method, headers: { ...headers, host: demoHost, authorization: `Bearer ${token}`, ...(origin && { origin: `http://${demoHost}` }) } },
    (reply) => {
      answer.writeHead(reply.statusCode!, reply.headers);
      reply.pipe(answer);
    },
  );
  passed.on('error', () => answer.destroy());
  asked.pipe(passed);
});
server.on('error', (error) => stop(error.message));
await new Promise<void>((ready) => server.listen(port, '127.0.0.1', ready));

// The demo leaves its files there when lgtm closes it, so the next one takes them away.
const temp = join(tmpdir(), 'lgtm-site');
rmSync(temp, { recursive: true, force: true, maxRetries: 5 });
mkdirSync(temp);
const demo = spawn(process.execPath, [DEMO, String(inner)], {
  stdio: ['ignore', 'pipe', 'inherit'],
  windowsHide: true,
  env: { ...process.env, ...sameClock, TEMP: temp, TMP: temp, TMPDIR: temp },
});
demo.on('exit', (code) => stop(`The demo ended with ${code}`));

let said = '';
demo.stdout.setEncoding('utf8').on('data', (text: string) => {
  if (token) return;
  said += text;
  token = /\?token=(\S+)\s/.exec(said)?.[1] ?? '';
  if (token) console.log(`Open http://localhost:${port}`);
});

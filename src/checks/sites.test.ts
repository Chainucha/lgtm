import { type ChildProcess, execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { freePort } from './pictures.ts';
import { closeTree } from './run-command.ts';

const SITES = join(import.meta.dirname, '../../scripts/sites');
/** Stands in for a program of the project, and writes down the settings it got. */
const PROBE = "require('node:fs').writeFileSync(`seen-${process.argv[2].replace(/\\W/g, '-')}.json`, JSON.stringify({ ...process.env, now: Date.now() }));";

let folder: string;
let started: ChildProcess[] = [];

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'lgtm-sites-'));
  execFileSync('git', ['-C', folder, 'init', '-q']);
});
afterEach(async () => {
  await Promise.all(started.map(closeTree));
  started = [];
});

function write(files: Record<string, string>) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), text);
  }
}

async function start(site: string, env: Record<string, string> = {}) {
  const port = await freePort();
  const child = spawn(process.execPath, [join(SITES, site), String(port)], { cwd: folder, stdio: ['ignore', 'pipe', 'pipe'], detached: process.platform !== 'win32', env: { ...process.env, ...env } });
  started.push(child);
  const said = { text: '' };
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (piece) => (said.text += piece));
  return { port, child, said };
}

const rankingSite = {
  '.env.example': '# DATABASE_URL=postgres://...\nRESEND_API_KEY=\n#EMAIL_TRANSPORT=resend\nmoderator_password=\nSITE_URL=\n',
  'scripts/migrate.ts': '',
  'scripts/seed.ts': '',
  'node_modules/tsx/dist/cli.mjs': `import { createRequire } from 'node:module'; const require = createRequire(import.meta.url); ${PROBE}`,
  'node_modules/next/dist/bin/next': PROBE,
};

test('ranking-site gets a made-up value for every setting, and nothing of the caller', async () => {
  write(rankingSite);
  execFileSync('git', ['-C', folder, 'add', '.env.example'], { stdio: 'ignore' });
  const real = { DATABASE_URL: 'real', RESEND_API_KEY: 'real', email_transport: 'real', MODERATOR_PASSWORD: 'real' };
  const { child, port } = await start('ranking-site.ts', { ...real, SITE_TIME: '2026-03-04T05:06:07.000Z' });
  await once(child, 'close');
  for (const program of ['scripts-migrate-ts', 'scripts-seed-ts', 'dev']) {
    const env = JSON.parse(readFileSync(join(folder, `seen-${program}.json`), 'utf8'));
    expect(Object.values(env)).not.toContain('real');
    expect(env).toMatchObject({ RESEND_API_KEY: '', EMAIL_TRANSPORT: '', SITE_URL: `http://localhost:${port}`, now: Date.parse('2026-03-04T05:06:07Z') });
    expect(env.DATABASE_URL).toMatch(/^postgres:\/\/postgres:postgres@127\.0\.0\.1:/);
  }
}, 30_000);

test('ranking-site does not start in a folder with an .env file that Git does not track', async () => {
  write({ ...rankingSite, '.env.local': 'RESEND_API_KEY=production' });
  execFileSync('git', ['-C', folder, 'add', '.env.example'], { stdio: 'ignore' });
  const { child, said } = await start('ranking-site.ts');
  expect((await once(child, 'close'))[0]).toBe(1);
  expect(said.text).toContain('.env.local can hold real keys');
  expect(said.text).not.toContain('production');
}, 30_000);

test('a plain browser gets into the demo of lgtm, and its time is the one asked for', async () => {
  write({
    'scripts/demo/serve.ts': `import { createServer } from 'node:http';
const port = process.argv[2];
createServer((asked, answer) => answer.end(JSON.stringify({ ...asked.headers, now: Date.now() }))).listen(Number(port), '127.0.0.1');
console.log(\`Open http://lgtm.localhost:\${port}/?token=made-up\`);`,
  });
  const { port, said } = await start('lgtm.ts', { SITE_TIME: '2026-03-04T05:06:07.000Z' });
  await expect.poll(() => said.text, { timeout: 20_000 }).toContain(`Open http://localhost:${port}`);
  const seen = await (await fetch(`http://127.0.0.1:${port}/`, { headers: { origin: `http://localhost:${port}` } })).json();
  expect(seen).toMatchObject({ authorization: 'Bearer made-up', now: Date.parse('2026-03-04T05:06:07Z') });
  expect(seen.origin).toBe(`http://${seen.host}`);
  expect(said.text).not.toContain('made-up');
}, 30_000);

test('a commit of lgtm without the demo says so', async () => {
  const { child, said } = await start('lgtm.ts');
  expect((await once(child, 'close'))[0]).toBe(1);
  expect(said.text).toContain('has no scripts/demo/serve.ts');
}, 30_000);

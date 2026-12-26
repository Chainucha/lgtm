import { execFileSync, spawn } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { freePort } from '../../src/checks/pictures.ts';
import { sameClock, siteTime } from './fixed-clock.ts';

/**
 * Serves ranking-site with made-up data, for pictures: `node <this file> 4600`.
 * Run it in a copy of ranking-site at any commit. Its database lives in the memory of this program, and no real key can reach it.
 */
const port = Number(process.argv[2]);

function stop(why: string): never {
  console.error(why);
  process.exit(1);
}
if (!Number.isInteger(port) || port < 1024) stop('Say which port, for example: node scripts/sites/ranking-site.ts 4600');

const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0');
const own = readdirSync('.').filter((name) => /^\.env/i.test(name) && !tracked.includes(name));
if (own.length) stop(`${own.join(', ')} can hold real keys, so the site does not start here. Use a clean copy`);
if (!existsSync('.env.example')) stop('This commit has no .env.example, so lgtm cannot tell which settings need a made-up value');

const databasePort = await freePort();
const made: Record<string, string> = {
  DATABASE_URL: `postgres://postgres:postgres@127.0.0.1:${databasePort}/postgres?max=1`,
  SITE_URL: `http://localhost:${port}`,
  SUBMISSIONS_OPEN: 'true',
  NEXT_TELEMETRY_DISABLED: '1',
};
// Next and tsx fill in only what is missing, so an empty value keeps a real one out too. The names in comments count as well.
for (const [, name] of readFileSync('.env.example', 'utf8').matchAll(/^[ \t#]*(?:export[ \t]+)?([A-Za-z_]\w*)[ \t]*=/gm)) made[name!] ??= '';

// Windows finds a name in small letters too, so the caller's own values go out whatever their case is.
const names = new Set(Object.keys(made).map((name) => name.toUpperCase()));
const others = Object.entries(process.env).filter(([name]) => !names.has(name.toUpperCase()));
const env = { ...Object.fromEntries(others), ...made, ...sameClock };

// Without a shell and without npx, which would get a missing program from the internet.
const start = (...args: string[]) => spawn(process.execPath, args, { stdio: 'inherit', windowsHide: true, env });
const ended = (...args: string[]) => new Promise<number | null>((resolve) => start(...args).on('exit', resolve));

if (siteTime !== null) {
  // Two games of the same moment would stand in a random order. So for the database, which runs in this program, time goes on a little each time it looks.
  let last = siteTime - 60_000;
  Date.now = () => ++last;
}
const db = await PGlite.create();
await new PGLiteSocketServer({ db, host: '127.0.0.1', port: databasePort, maxConnections: 20 }).start();
for (const script of ['scripts/migrate.ts', 'scripts/seed.ts', 'scripts/seed-promotions.ts']) {
  if (!existsSync(script)) continue;
  if (await ended('node_modules/tsx/dist/cli.mjs', script)) stop(`${script} failed`);
}
stop(`next dev ended with ${await ended('node_modules/next/dist/bin/next', 'dev', '--hostname', '127.0.0.1', '--port', String(port))}`);

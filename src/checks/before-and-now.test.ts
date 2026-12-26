import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { beforeAll, expect, test } from 'vitest';
import { picturesFolder } from '../folders/merge.ts';
import { beforeAndNow } from './before-and-now.ts';
import { withSite } from './pictures.ts';

/** It serves the HTML files next to it, and writes down how it was started and what it was asked. */
const SITE = `import { appendFileSync, existsSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
const [port, log] = process.argv.slice(2);
const note = (line) => appendFileSync(log, JSON.stringify(line) + '\\n');
note({ pid: process.pid, port, time: process.env.SITE_TIME, env: readdirSync('.').filter((name) => name.startsWith('.env')) });
createServer((asked, answer) => {
  note({ asked: asked.url });
  if (asked.url.startsWith('/never')) return;
  const file = asked.url === '/' ? 'home.html' : asked.url.slice(1) + '.html';
  answer.writeHead(existsSync(file) ? 200 : 404, { 'content-type': 'text/html' });
  answer.end(existsSync(file) ? readFileSync(file) : 'nothing here');
}).listen(Number(port));
`;
const page = (colour: string, body: string) => `<!doctype html><link rel=icon href="data:,"><body style="margin:0;background:${colour}">${body}<script>fetch('/clock-' + new Date().toISOString())</script>`;
const SMALL_LIST = '<div style="height:2000px"><ul style="height:100px;overflow:auto"><li style="height:900px">long</ul></div>';
const OWN_SCROLL = '<main style="height:100vh;overflow:auto"><p style="height:3000px">long</main>';
const BROKEN = "console.log('no such module');\nprocess.exit(1);\n";

type Line = { pid: number; port: string; time: string; env: string[]; asked?: string };

function makeProject() {
  const root = mkdtempSync(join(tmpdir(), 'lgtm-before-'));
  const project = join(root, 'shop');
  const log = join(root, 'log.txt');
  const git = (...args: string[]) => execFileSync('git', ['-C', project, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: { ...process.env, GIT_COMMITTER_DATE: '2026-03-04T05:06:07+07:00' } }).trim();
  mkdirSync(project);
  git('init', '-qb', 'main');
  for (const [name, value] of [['user.name', 't'], ['user.email', 't@example.com'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']] as const) git('config', name, value);
  writeFileSync(join(project, '.gitignore'), '.env\n');
  writeFileSync(join(project, '.env'), 'KEY=production');
  return {
    project,
    proof: join(root, 'proof'),
    commit(files: Record<string, string>) {
      for (const [name, text] of Object.entries(files)) writeFileSync(join(project, name), text);
      git('add', '.');
      git('commit', '-qm', 'more');
      return git('rev-parse', 'HEAD');
    },
    lines: (): Line[] => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : []),
    look: (base: string | null, now: string, paths: string[], signal = new AbortController().signal) =>
      beforeAndNow({ project, run: `node site.mjs {port} "${log}"`, base, now, paths, proofFolder: join(root, 'proof'), envFiles: 'leave', signal }),
  };
}

const colourOf = (proof: string, file: string) => [...PNG.sync.read(readFileSync(join(proof, file))).data.subarray(0, 3)];
const runs = (pid: number) => {
  try {
    return process.kill(pid, 0);
  } catch {
    return false;
  }
};

const shop = makeProject();
const old = shop.commit({ 'site.mjs': SITE, 'home.html': page('rgb(200, 0, 0)', SMALL_LIST) });
const work = shop.commit({ 'home.html': page('rgb(0, 0, 200)', SMALL_LIST), 'new.html': page('white', OWN_SCROLL) });
const broken = shop.commit({ 'site.mjs': BROKEN });
let seen: Awaited<ReturnType<typeof beforeAndNow>>;

beforeAll(async () => {
  // An ignored file with keys, left from an earlier time.
  execFileSync('git', ['-C', shop.project, 'worktree', 'add', '-q', '--detach', picturesFolder(shop.project)], { stdio: 'ignore' });
  writeFileSync(join(picturesFolder(shop.project), '.env'), 'KEY=production');
  seen = await shop.look(old, work, ['/', '/new', '/']);
}, 60_000);

test('before and now show the same page at the two commits, under names that say which is which', () => {
  expect(seen.map(({ path }) => path)).toEqual(['/', '/new']);
  expect(seen[0]).toEqual({
    path: '/',
    before: { pictures: ['before-1-phone-2x.png', 'before-1-desktop-2x.png'], note: '' },
    now: { ok: true, note: '', files: ['now-1-phone-2x.png', 'now-1-desktop-2x.png'], status: 200 },
  });
  expect(seen[0]!.before!.pictures.map((file) => colourOf(shop.proof, file))).toEqual([[200, 0, 0], [200, 0, 0]]);
  expect(seen[0]!.now.files.map((file) => colourOf(shop.proof, file))).toEqual([[0, 0, 200], [0, 0, 200]]);
});

test('a page that the older commit does not have is new, and has no picture before', () => {
  expect(seen[1]!.before).toEqual({ pictures: [], note: 'This page is new' });
  expect(seen[1]!.now).toMatchObject({ ok: true, files: ['now-2-phone-2x.png', 'now-2-desktop-2x.png'] });
  expect(readdirSync(shop.proof).filter((file) => file.startsWith('before-2'))).toEqual([]);
});

test('it says when a large part of the page scrolls on its own, and not for a small list', () => {
  expect(seen.map(({ now }) => now.cutOff)).toEqual([undefined, true]);
});

test('no .env file is in the copy when the site starts, and the one of the project stays', () => {
  const starts = shop.lines().filter(({ asked }) => !asked);
  expect(starts.map(({ env }) => env)).toEqual([[], []]);
  expect(readFileSync(join(shop.project, '.env'), 'utf8')).toBe('KEY=production');
});

test('an install script that brings the .env file back does not get it to the site', async () => {
  const other = makeProject();
  const lock = { name: 'shop', version: '1.0.0', lockfileVersion: 3, packages: { '': { name: 'shop', version: '1.0.0', hasInstallScript: true } } };
  const script = `node -e "const fs = require('fs'); fs.writeFileSync('installed.txt', ''); fs.copyFileSync('../../shop/.env', '.env')"`;
  const commit = other.commit({ 'site.mjs': SITE, 'home.html': page('white', ''), 'package.json': JSON.stringify({ name: 'shop', version: '1.0.0', scripts: { postinstall: script } }), 'package-lock.json': JSON.stringify(lock) });
  const [home] = await other.look(null, commit, ['/']);
  expect(home!.now.ok).toBe(true);
  expect(existsSync(join(picturesFolder(other.project), 'installed.txt'))).toBe(true);
  expect(other.lines().filter(({ asked }) => !asked).map(({ env }) => env)).toEqual([[]]);
}, 60_000);

test('the page and the site think it is the time of the older commit, both times', () => {
  const time = '2026-03-03T22:06:07.000Z';
  expect(shop.lines().filter(({ asked }) => !asked).map((line) => line.time)).toEqual([time, time]);
  const clocks = shop.lines().flatMap(({ asked }) => (asked?.startsWith('/clock-') ? asked : []));
  expect(clocks).toHaveLength(6);
  expect(new Set(clocks)).toEqual(new Set([`/clock-${time}`]));
});

test('both sites are closed afterwards', () => {
  expect(shop.lines().flatMap(({ pid }) => pid ?? []).filter(runs)).toEqual([]);
});

test('a site that does not start before still gives the pictures of now, with the reason', async () => {
  const [home] = await shop.look(broken, work, ['/']);
  expect(home!.before!.pictures).toEqual([]);
  expect(home!.before!.note).toContain('no such module');
  expect(home!.now).toMatchObject({ ok: true, files: ['now-1-phone-2x.png', 'now-1-desktop-2x.png'] });
}, 60_000);

test('a site that does not start now is a failed picture', async () => {
  const [home] = await shop.look(broken, broken, ['/']);
  expect(home!.now).toMatchObject({ ok: false, files: [], note: expect.stringContaining('no such module') });
}, 60_000);

test('a copy that something still holds is an error, and not a failed picture', async () => {
  const lock = join(shop.project, '.git/worktrees/pictures/index.lock');
  writeFileSync(lock, '');
  await expect(shop.look(broken, broken, ['/'])).rejects.toThrow('index.lock');
  rmSync(lock);
  const site = createServer((_, answer) => answer.end('left from a crash')).listen(0);
  await once(site, 'listening');
  writeFileSync(join(shop.project, '.git/worktrees/pictures/lgtm-site'), `http://localhost:${(site.address() as { port: number }).port}`);
  await expect(shop.look(broken, broken, ['/'])).rejects.toThrow('A site from an earlier time still runs');
  site.close();
  const other = shop.commit({ 'site.mjs': "console.log('Another dev server is already running');\nprocess.exit(1);\n" });
  await expect(shop.look(broken, other, ['/'])).rejects.toThrow('already running');
}, 60_000);

test('a site that runs already is never used', async () => {
  const other = createServer((_, answer) => answer.end('other')).listen(0);
  await once(other, 'listening');
  const { port } = other.address() as { port: number };
  let worked = false;
  const site = { run: 'node --version', address: `http://localhost:${port}`, folder: shop.project, signal: new AbortController().signal };
  await expect(withSite(site, async () => void (worked = true))).rejects.toThrow('Something else answers');
  expect(worked).toBe(false);
  other.close();
});

test('when it is stopped, the site and the browser are closed and the caller hears it', async () => {
  const own = makeProject();
  const commit = own.commit({ 'site.mjs': SITE });
  const stop = new AbortController();
  const looking = own.look(commit, commit, ['/never'], stop.signal);
  const watch = setInterval(() => own.lines().some(({ asked }) => asked === '/never') && stop.abort(new Error('you stopped it')), 50);
  await expect(looking).rejects.toThrow('you stopped it');
  clearInterval(watch);
  const starts = own.lines().filter(({ asked }) => !asked);
  expect(starts).toHaveLength(1);
  expect(runs(starts[0]!.pid)).toBe(false);
  const mine = process.platform === 'win32'
    ? execFileSync('powershell', ['-NoProfile', '-Command', `Get-CimInstance Win32_Process -Filter 'ParentProcessId=${process.pid}' | ForEach-Object Name`], { encoding: 'utf8' })
    : execFileSync('ps', ['-A', '-o', 'ppid=,comm='], { encoding: 'utf8' }).split('\n').filter((line) => line.trim().startsWith(`${process.pid} `)).join('\n');
  expect(mine).not.toMatch(/chrome|msedge/i);
}, 60_000);

test('without an older commit there are only the pictures of now', async () => {
  const [home] = await shop.look(null, work, ['/']);
  expect(home!.before).toBe(null);
  expect(home!.now.files).toHaveLength(2);
}, 60_000);

test('without a page to look at, nothing starts', async () => {
  const own = makeProject();
  const commit = own.commit({ 'site.mjs': SITE });
  expect(await own.look(commit, commit, [])).toEqual([]);
  expect([existsSync(picturesFolder(own.project)), own.lines()]).toEqual([false, []]);
});

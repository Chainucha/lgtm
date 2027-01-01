import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, test } from 'vitest';
import type { Evidence, Shows, ShowsResult } from '../core/proof.ts';
import { runChecks } from './checks.ts';

/** `/` is home.html. A folder with the file `broken` has a site that cannot start. */
const SITE = `import { existsSync, readFileSync } from 'node:fs';
import { createServer } from 'node:http';
if (existsSync('broken')) throw new Error('no database for s3cret-value');
createServer((asked, answer) => {
  const file = asked.url === '/' ? 'home.html' : asked.url.slice(1) + '.html';
  answer.writeHead(existsSync(file) ? 200 : 404, { 'content-type': 'text/html' });
  answer.end(existsSync(file) ? readFileSync(file) : 'nothing here');
}).listen(Number(process.argv[2]));
`;
const page = (button: string) => `<!doctype html><link rel=icon href="data:,"><body style="margin:0;background:white"><div style="height:300px"></div><div style="margin-left:40px;width:200px;height:48px;background:${button}"></div><div style="height:300px"></div>`;
const root = mkdtempSync(join(tmpdir(), 'lgtm-site-'));
const project = join(root, 'shop');
const git = (...args: string[]) => execFileSync('git', ['-C', project, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
const write = (name: string, text: string) => writeFileSync(join(project, name), text);
function commit(): string {
  git('add', '.');
  git('commit', '-qm', 'more');
  return git('rev-parse', 'HEAD');
}
const home: Shows = { decision: 'd1', kind: 'page', what: '/', says: { changed: true, text: 'The button is green.' } };
const shown = ({ shows }: Evidence, what: string) => shows.find((one) => one.what === what)!;

type Options = { base?: string; lastTry?: { folder: string; shows: ShowsResult[] }; site?: false };
const look = (run: number, now: string, shows: Shows[], { base, lastTry, site }: Options = {}) =>
  runChecks({
    run, folder: project, checks: [], shows, proofFolder: join(root, `proof-${run}`),
    ...(site !== false && { site: { project, run: 'node site.mjs {port}', commit: now, envFiles: 'leave' as const, ...(base && { base }) } }),
    ...(lastTry && { lastTry }),
    clean: (text) => text.replaceAll('s3cret-value', '[hidden]'), signal: new AbortController().signal, keepTests: () => {},
  });

let first: string;
let second: string;
let answered: Evidence;
beforeAll(async () => {
  mkdirSync(project);
  git('init', '-qb', 'main');
  for (const [name, value] of [['user.name', 't'], ['user.email', 't@example.com'], ['core.autocrlf', 'false'], ['commit.gpgsign', 'false']] as const) git('config', name, value);
  write('site.mjs', SITE);
  write('home.html', page('red'));
  write('about.html', page('grey'));
  first = commit();
  write('home.html', page('blue'));
  write('new.html', page('blue'));
  second = commit();
  answered = await look(1, second, [home, { ...home, what: '/about' }, { ...home, what: '/new' }], { base: first });
  // It starts the site and a browser, which took over a minute beside the other tests on a busy computer.
}, 180_000);

test('a page comes with how it was before, and with the area that is different', () => {
  const { result, pictures, against } = shown(answered, '/');
  expect(result).toBe('passed');
  expect(pictures).toHaveLength(2);
  expect(against).toMatchObject([{ label: 'Before', note: '', pictures: [expect.stringContaining('phone'), expect.stringContaining('desktop')] }]);
  expect(against![0]!.differences).toEqual([
    { kind: 'areas', boxes: [{ x: 40, y: 296, width: 200, height: 56 }] },
    { kind: 'areas', boxes: [{ x: 40, y: 296, width: 200, height: 56 }] },
  ]);
});

test('a page that looks the same as before says so, also when the worker claims a change', () => {
  const { result, against } = shown(answered, '/about');
  expect(result).toBe('passed');
  expect(against![0]!.differences).toEqual([{ kind: 'same' }, { kind: 'same' }]);
});

test('a new page has no picture before, and that is no failure', () => {
  expect(shown(answered, '/new')).toMatchObject({ result: 'passed', against: [{ label: 'Before', note: 'This page is new', pictures: [null, null], differences: [null, null] }] });
});

test('after your answer a page also comes with the last try, and keeps its own copy of those pictures', async () => {
  write('home.html', page('green'));
  const { against } = shown(await look(2, commit(), [home], { base: first, lastTry: { folder: join(root, 'proof-1'), shows: answered.shows } }), '/');
  expect(against!.map(({ label }) => label)).toEqual(['Before', 'Last try']);
  expect(against!.flatMap(({ differences }) => differences.map((one) => one!.kind))).toEqual(['areas', 'areas', 'areas', 'areas']);
  expect(readdirSync(join(root, 'proof-2'))).toEqual(expect.arrayContaining(against![1]!.pictures as string[]));
}, 60_000);

test('pictures of the last try that you deleted break no check, and one that is left is still compared', async () => {
  const folder = join(root, 'proof-pruned');
  cpSync(join(root, 'proof-1'), folder, { recursive: true });
  const [phone, desktop] = shown(answered, '/').pictures as [string, string];
  rmSync(join(folder, phone));
  const now = git('rev-parse', 'HEAD');
  const some = shown(await look(6, now, [home], { lastTry: { folder, shows: answered.shows } }), '/');
  expect(some.result).toBe('passed');
  expect(some.against).toMatchObject([{ label: 'Last try', pictures: [null, `last-${desktop}`] }]);
  expect(some.against![0]!.differences[0]).toBeNull();
  rmSync(join(folder, desktop));
  expect(shown(await look(7, now, [home], { lastTry: { folder, shows: answered.shows } }), '/')).toMatchObject({ result: 'passed', against: [] });
}, 60_000);

test('when the older site does not start, the page still passes and the reason has no secret in it', async () => {
  write('broken', '');
  const broken = commit();
  git('rm', '-q', 'broken');
  const { result, pictures, against } = shown(await look(3, commit(), [home], { base: broken }), '/');
  expect([result, pictures.length]).toEqual(['passed', 2]);
  expect(against![0]).toMatchObject({ label: 'Before', pictures: [null, null] });
  expect(against![0]!.note).toContain('no database for [hidden]');
}, 60_000);

test('a step or a design from the site gets only its picture of now, which leaves out files that are in no commit', async () => {
  write('home.html', page('orange'));
  const { shows } = await look(4, git('rev-parse', 'HEAD'), [{ ...home, kind: 'step', name: '1: open' }, { ...home, kind: 'design', name: 'A: calm', what: '/about' }], { base: first });
  git('checkout', '-q', '--', 'home.html');
  const note = 'Some files are in no commit, so this picture leaves them out';
  expect(shows.map(({ kind, result, pictures, against, note }) => [kind, result, pictures.length, against, note])).toEqual([['step', 'passed', 2, undefined, note], ['design', 'passed', 2, undefined, note]]);
  expect(readdirSync(join(root, 'proof-4')).filter((name) => name.startsWith('before'))).toEqual([]);
}, 60_000);

test('without a site in the project file, the page says why there is no picture', async () => {
  expect(shown(await look(5, second, [home], { site: false }), '/')).toMatchObject({ result: 'missing', note: 'The project file has no site, so lgtm could not open the page', pictures: [] });
});

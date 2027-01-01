import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { chromium } from 'playwright-core';
import { beforeEach, expect, test } from 'vitest';
import type { Shows } from '../core/proof.ts';
import type { TestList } from '../core/test-list.ts';
import { mainBranch } from '../folders/copy.ts';
import { branchHere, putTogether } from '../folders/merge.ts';
import { versionOf, versionsUpTo } from '../folders/snapshot.ts';
import { runChecks } from './checks.ts';
import { runCommand } from './run-command.ts';
import { suggestChecks } from './suggest.ts';

let folder: string;
const git = (...args: string[]) => execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8' });
const write = (file: string, text: string) => writeFileSync(join(folder, file), text);

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'lgtm-checks-'));
  git('init', '-q');
  git('config', 'user.email', 'test@example.com');
  git('config', 'user.name', 'Test');
  write('package.json', JSON.stringify({ type: 'module', scripts: { test: 'node --test' } }));
  mkdirSync(join(folder, 'test'));
  mkdirSync(join(folder, 'design'));
  write('test/a.test.js', "import { test } from 'node:test';\ntest('says hello', () => console.log('key s3cret-value'));\ntest('counts', () => { throw new Error('off by one'); });");
  git('add', '.');
  git('commit', '-qm', 'start');
});

const kept: [string, TestList][] = [];
const run = (shows: Shows[], checks = suggestChecks(folder).checks) =>
  runChecks({
    keepTests: (...list) => void kept.push(list),
    run: 1, folder, checks, shows, proofFolder: `${folder}-proof`,
    clean: (text) => text.replaceAll('s3cret-value', '[hidden]'), signal: new AbortController().signal,
  });

test('a check without test names keeps what all of its output says went wrong, and not only the end', async () => {
  write('types.js', "for (let i = 0; i < 3; i++) console.log('a.ts(' + i + ',1): error TS2322'); for (let i = 0; i < 90; i++) console.log('see the log'); process.exit(1);");
  const { checks: [types] } = await run([], [{ name: 'Types', run: 'node types.js', minutes: 1 }]);
  expect(types!.end).not.toContain('TS2322');
  expect(types!.errors).toMatchObject({ count: 3, kinds: [expect.any(String)] });
});

test('a link that a check leaves beside its results goes, and what it leads to stays', async () => {
  const outside = mkdtempSync(join(tmpdir(), 'lgtm-outside-'));
  writeFileSync(join(outside, 'mine.txt'), 'mine');
  write('leave.js', "import { symlinkSync } from 'node:fs'; import { dirname, join } from 'node:path'; const folder = dirname(process.argv[2]); symlinkSync(process.argv[3], join(folder, 'linked'), 'junction'); console.log(folder);");
  const { checks: [left] } = await run([], [{ name: 'Leaves a link', run: `node leave.js {results} "${outside}"`, minutes: 1 }]);
  expect(left).toMatchObject({ ok: true });
  expect([existsSync(left!.end), readFileSync(join(outside, 'mine.txt'), 'utf8')]).toEqual([false, 'mine']);
});

test('a check may delete the folder of its results', async () => {
  write('tidy.js', "import { rmSync } from 'node:fs'; import { dirname } from 'node:path'; rmSync(dirname(process.argv[2]), { recursive: true });");
  const { checks: [tidy] } = await run([], [{ name: 'Tidies up', run: 'node tidy.js {results}', minutes: 1 }]);
  expect(tidy).toMatchObject({ ok: true });
});

test('runs the tests of a real project and looks up the named ones', async () => {
  const evidence = await run([
    { decision: 'd1', kind: 'test', what: 'says hello' },
    { decision: 'd2', kind: 'test', what: 'counts' },
    { decision: 'd3', kind: 'test', what: 'made up' },
    { decision: 'd4', kind: 'page', what: '/' },
  ]);
  expect(evidence.checks).toMatchObject([{ name: 'Tests', ok: false, tests: { passed: 1, failed: 1, names: ['counts'] } }]);
  expect(evidence.checks[0]).not.toHaveProperty('errors');
  expect(evidence.shows.map(({ result }) => result)).toEqual(['passed', 'failed', 'missing', 'missing']);
  expect(evidence.shows.map(({ misnamed }) => !!misnamed)).toEqual([false, false, true, false]);
  expect(evidence.steady).toBe(true);
  const log = readFileSync(join(`${folder}-proof`, evidence.checks[0]!.log), 'utf8');
  expect(log).toContain('off by one');
  expect(log + JSON.stringify(evidence)).not.toContain('s3cret-value');
});

test('keeps the names of the tests under the content they ran on, and only when everything passed', async () => {
  kept.length = 0;
  await run([]);
  expect(kept).toEqual([]);
  write('test/a.test.js', "import { test } from 'node:test';\ntest('says hello', () => {});\ntest('later', { skip: true }, () => {});");
  await run([]);
  git('add', '.');
  git('commit', '-qm', 'second');
  expect(kept).toEqual([[expect.any(String), { ran: ['says hello'], skipped: ['later'] }]]);
  expect((await versionsUpTo(folder, 'HEAD'))[0]).toBe(kept[0]![0]);
  expect(await versionsUpTo(folder, 'HEAD')).toHaveLength(2);
});

test('a secret in the name of a test is hidden in what lgtm keeps and says', async () => {
  kept.length = 0;
  write('test/a.test.js', "import { test } from 'node:test';\ntest('logs in with s3cret-value', () => {});");
  const { shows } = await run([{ decision: 'd1', kind: 'test', what: 'logs in with value' }]);
  expect(shows[0]!.note).toContain('logs in with [hidden]');
  expect(kept[0]![1].ran).toEqual(['logs in with [hidden]']);
});

test('a wrong test name gets the closest names, and only when the checks list their tests', async () => {
  const wrong: Shows = { decision: 'd1', kind: 'test', what: 'hello is said' };
  const [listed] = (await run([wrong])).shows;
  expect(listed).toMatchObject({ result: 'missing', misnamed: true, note: 'No test with this name ran. The closest name is "says hello"' });
  const [unlisted] = (await run([wrong], [{ name: 'Tests', run: 'node --version', minutes: 1 }])).shows;
  expect(unlisted).toMatchObject({ result: 'missing', note: 'No test with this name ran' });
  expect(unlisted).not.toHaveProperty('misnamed');
});

test('takes a picture of each design in the task folder, and of nothing outside it', async () => {
  write('design/a.html', '<h1>calm</h1>');
  write('design/b.html', '<h1>loud</h1>');
  writeFileSync(`${folder}-outside.html`, 'x');
  const design = (name: string, what: string) => ({ decision: 'd1', kind: 'design' as const, name, what });
  const { shows } = await run([design('A', 'design/a.html'), design('B', 'design/b.html'), design('C', `../${basename(folder)}-outside.html`), design('D', 'design/none.html')], []);
  expect(shows.map(({ result, pictures }) => [result, pictures.length])).toEqual([['passed', 2], ['passed', 2], ['missing', 0], ['missing', 0]]);
  expect(shows[1]!.pictures).toEqual(['design-2-phone-2x.png', 'design-2-desktop-2x.png']);
}, 30_000);

test('pictures are sharp, a picture file gets the whole width, and a very tall page is still whole', async () => {
  write('design/tall.html', '<body style="margin:0"><div style="height:9000px">tall</div></body>');
  const browser = await chromium.launch({ channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 780, height: 3000 } });
  await page.setContent('<body style="background: red">');
  await page.screenshot({ path: join(folder, 'design/phone.png') });
  await browser.close();
  const design = (name: string, what: string) => ({ decision: 'd1', kind: 'design' as const, name, what });
  await run([design('A', 'design/phone.png'), design('B', 'design/tall.html')], []);
  const phone = (n: number, sharp: string) => readFileSync(join(`${folder}-proof`, `design-${n}-phone${sharp}.png`));
  const size = (png: Buffer) => [png.readUInt32BE(16), png.readUInt32BE(20)];
  expect(size(phone(1, '-2x'))).toEqual([780, 3000]);
  expect(size(phone(2, ''))).toEqual([390, 9000]);
}, 60_000);

test('notices code that changes while the checks run', async () => {
  const evidence = await run([], [{ name: 'Writes', run: 'node -e "fs.writeFileSync(\'new.txt\',\'x\')"', minutes: 1 }]);
  expect(evidence).toMatchObject({ steady: false, checks: [{ ok: true }] });
});

test('the version follows the content, not the commit', async () => {
  const first = await versionOf(folder);
  write('new.txt', 'one');
  const changed = await versionOf(folder);
  expect(changed).not.toBe(first);
  expect(git('status', '--short').trim()).toBe('?? new.txt');
  git('add', '.');
  git('commit', '-qm', 'more');
  expect(await versionOf(folder)).toBe(changed);
});

test('stops a command that takes too long, with everything it started', async () => {
  const { ok, output, seconds } = await runCommand('node -e "setInterval(()=>{},1000)"', folder, { minutes: 0.02, signal: new AbortController().signal });
  expect(ok).toBe(false);
  expect(output).toContain('Stopped by lgtm');
  expect(seconds).toBeLessThan(10);
});

test('never suggests starting the site of a project with .env files', () => {
  write('package.json', JSON.stringify({ scripts: { dev: 'next dev' }, dependencies: { next: '16' } }));
  write('.env', 'DB_PASSWORD=real');
  expect(suggestChecks(folder).site).toBeUndefined();
});

test.each([
  [{ scripts: { test: 'vitest', lint: 'eslint' }, devDependencies: { vitest: '5' } }, ['Lint', 'Tests'], undefined],
  [{ scripts: { dev: 'next dev' }, dependencies: { next: '16' } }, [], 'http://localhost:3000'],
  [{ scripts: { test: 'echo "Error: no test specified" && exit 1' } }, [], undefined],
])('suggests checks from the scripts of a project', (file, names, address) => {
  write('package.json', JSON.stringify(file));
  const { checks, site } = suggestChecks(folder);
  expect(checks.map(({ name }) => name)).toEqual(names);
  expect(site?.address).toBe(address);
});

// It makes four merged folders with the real Git, which is slow on a busy computer.
test('Test together keeps a once check when the merged files are the same, and runs it when main moved', async () => {
  const project = folder;
  const proof = `${project}-proof`;
  const count = join(mkdtempSync(join(tmpdir(), 'lgtm-count-')), 'runs.txt').replaceAll('\\', '/');
  const counted = (name: string) => `node -e "require('fs').appendFileSync('${count}', '${name} ')"`;
  // The first check also lists a test, so the run has a list of tests to keep.
  const junit = join(mkdtempSync(join(tmpdir(), 'lgtm-junit-')), 'junit.cjs').replaceAll('\\', '/');
  writeFileSync(junit, `require('fs').writeFileSync(process.argv[2], '<testsuite><testcase name="a"/></testsuite>')`);
  const checks = [{ name: 'Fast', run: `${counted('fast')} && node ${junit} {results}`, minutes: 1 }, { name: 'Browser', run: counted('browser'), minutes: 1, once: true }];
  const check = (where: string, run: number, approved?: Parameters<typeof runChecks>[0]['approved']) =>
    runChecks({ keepTests: (...list) => void kept.push(list), run, folder: where, checks, shows: [], proofFolder: join(proof, String(run)), clean: (text) => text, signal: new AbortController().signal, ...(approved && { approved }) });
  const commit = (file: string) => {
    write(file, file);
    git('add', '.');
    git('commit', '-qm', file);
  };

  const main = git('branch', '--show-current').trim();
  git('switch', '-qc', 'work');
  commit('work.txt');
  const seen = await check(project, 1);
  const approved = { evidence: seen, folder: join(proof, '1') };
  const approvedCommit = git('rev-parse', 'HEAD').trim();
  git('switch', '-q', main);
  writeFileSync(count, '');
  kept.length = 0;

  const together = async () => {
    const made = await putTogether(project, approvedCommit, 'merge', 'leave', await branchHere(project, await mainBranch(project)));
    if (made.state !== 'ready') throw new Error(made.state);
    return made.folder;
  };
  const same = await check(await together(), 2, approved);
  expect(readFileSync(count, 'utf8')).toBe('fast ');
  expect(same.checks[1]).toMatchObject({ name: 'Browser', ok: true, kept: { at: seen.at } });
  expect(existsSync(join(proof, '2', same.checks[1]!.log))).toBe(true);
  expect(same.checks[0]).not.toHaveProperty('kept');
  // A kept check names no tests, so no list is saved over the one of the Check step.
  expect(kept).toEqual([]);

  writeFileSync(count, '');
  const gone = await check(await together(), 3, { ...approved, folder: join(proof, 'gone') });
  expect(readFileSync(count, 'utf8')).toBe('fast browser ');
  expect(gone.checks[1]).not.toHaveProperty('kept');
  expect(kept).toHaveLength(1);

  // You change a value after the Check step, and both folders have it now. The check never ran with it.
  const merged = await together();
  writeFileSync(join(project, '.git/info/exclude'), '.env\n');
  for (const where of [project, merged]) writeFileSync(join(where, '.env'), 'X=2');
  writeFileSync(count, '');
  const otherEnv = await check(merged, 5, approved);
  expect(readFileSync(count, 'utf8')).toBe('fast browser ');
  expect(otherEnv.checks[1]).not.toHaveProperty('kept');
  for (const where of [project, merged]) rmSync(join(where, '.env'));

  commit('other.txt');
  writeFileSync(count, '');
  const moved = await check(await together(), 4, approved);
  expect(readFileSync(count, 'utf8')).toBe('fast browser ');
  expect(moved.checks[1]).not.toHaveProperty('kept');
}, 90_000);

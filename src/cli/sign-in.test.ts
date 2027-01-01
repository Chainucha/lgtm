import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { signInScript, startAtSignIn } from './sign-in.ts';

const folder = () => mkdtempSync(join(tmpdir(), 'lgtm-sign-in-'));
const script = signInScript(['C:\\node.exe', 'C:\\lgtm\\start.ts']);

test('puts one file there, also when asked twice, and a newer one in its place', () => {
  const at = folder();
  expect(startAtSignIn(at, script)).toMatchObject({ ok: true, text: expect.stringContaining('ShellExecute') });
  expect(startAtSignIn(at, script)).toMatchObject({ ok: true, text: expect.stringContaining('already') });
  const moved = signInScript(['C:\\node.exe', 'D:\\lgtm\\start.ts']);
  startAtSignIn(at, moved);
  expect(readdirSync(at)).toEqual(['lgtm.wsf']);
  expect(readFileSync(join(at, 'lgtm.wsf'), 'utf8')).toBe(moved);
});

test('takes its file away, and says so when there is none', () => {
  const at = folder();
  writeFileSync(join(at, 'mine.lnk'), 'x');
  startAtSignIn(at, script);
  expect(startAtSignIn(at, null)).toMatchObject({ ok: true, text: expect.stringContaining('Deleted') });
  expect(startAtSignIn(at, null)).toEqual({ ok: true, text: 'lgtm does not start with the computer.' });
  expect(readdirSync(at)).toEqual(['mine.lnk']);
});

test.each([script, null])('leaves a file alone that is not from lgtm', (wanted) => {
  const at = folder();
  writeFileSync(join(at, 'lgtm.wsf'), 'somebody else');
  expect(startAtSignIn(at, wanted)).toMatchObject({ ok: false, text: expect.stringContaining('not from lgtm') });
  expect(readFileSync(join(at, 'lgtm.wsf'), 'utf8')).toBe('somebody else');
});

test.runIf(process.platform === 'win32')('a file that Windows does not let go is named, and nothing is thrown', () => {
  const at = folder();
  const file = join(at, 'lgtm.wsf');
  startAtSignIn(at, script);
  chmodSync(file, 0o444);
  expect(startAtSignIn(at, `${script} `)).toEqual({ ok: false, text: `${file} could not be changed (EPERM). Look whether it is read-only or open in another program, and then run this again.` });
  expect(readFileSync(file, 'utf8')).toBe(script);
  chmodSync(file, 0o666);
});

test('makes no folder where Windows has none', () => {
  const at = join(folder(), 'none');
  expect(startAtSignIn(at, script).ok).toBe(false);
  expect(existsSync(at)).toBe(false);
});

test.runIf(process.platform === 'win32')('Windows starts the program of the file, with any name of a folder', async () => {
  const at = join(folder(), "one & two 100% %TEMP% 'x' ไทย");
  mkdirSync(at);
  writeFileSync(join(at, 'probe.mjs'), `import { writeFileSync } from 'node:fs'; writeFileSync(process.argv[2], process.argv.slice(3).join('|'));`);
  const args = ["LGTM_HOME=C:\\my home & %TEMP% 'x'", 'ไทย'];
  startAtSignIn(at, signInScript([process.execPath, join(at, 'probe.mjs'), join(at, 'out.txt'), ...args]));
  execFileSync('wscript.exe', ['//B', join(at, 'lgtm.wsf')], { windowsHide: true });
  await expect.poll(() => existsSync(join(at, 'out.txt')) && readFileSync(join(at, 'out.txt'), 'utf8'), { timeout: 15_000 }).toBe(args.join('|'));
});

test.runIf(process.platform === 'win32')('the setup changes the start with the computer only when you say so', () => {
  const root = folder();
  const at = join(root, 'apps/Microsoft/Windows/Start Menu/Programs/Startup');
  mkdirSync(at, { recursive: true });
  const env = { ...process.env, USERPROFILE: join(root, 'me'), HOME: join(root, 'me'), APPDATA: join(root, 'apps'), CLAUDE_CONFIG_DIR: '', LGTM_CLAUDE_VERSION: '2.1.358', LGTM_HOME: join(root, 'my home'), LGTM_PORT: '4600' };
  const setup = (...flags: string[]) => spawnSync(process.execPath, [join(import.meta.dirname, '../../scripts/setup.ts'), '--no-link', ...flags], { env, encoding: 'utf8', windowsHide: true });
  const file = join(at, 'lgtm.wsf');

  expect(setup('--with-computer').stdout).toContain(`Wrote ${file}`);
  const made = readFileSync(file, 'utf8');
  // A home and a port of your own count after a sign-in too.
  for (const part of ['start-hidden.ts', 'my home', 'LGTM_PORT=4600']) expect(made).toContain(part);
  setup();
  expect(readFileSync(file, 'utf8')).toBe(made);
  expect(setup('--with-computer', '--not-with-computer')).toMatchObject({ status: 1, stderr: expect.stringContaining('Nothing was changed') });
  expect(existsSync(file)).toBe(true);
  expect(setup('--not-with-computer').status).toBe(0);
  expect(readdirSync(at)).toEqual([]);
});

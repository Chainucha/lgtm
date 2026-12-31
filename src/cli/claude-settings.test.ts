import { spawn, spawnSync } from 'node:child_process';
import { chmodSync, closeSync, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from 'vitest';
import { withLgtm } from './claude-settings.ts';

const after = (settings: object) => JSON.parse(withLgtm(JSON.stringify(settings)).text);
type Hook = { command: string; args?: string[] };
const commands = (groups: { hooks: Hook[] }[]) => groups.flatMap(({ hooks }) => hooks.map(({ command, args }) => (args?.includes('lgtm listen') ? 'lgtm' : command)));

test('adds the rule and the hooks, and keeps every other setting and hook in its order', () => {
  const mine = (command: string) => ({ matcher: '', hooks: [{ type: 'command', command, timeout: 5 }] });
  const before = {
    zeta: 1,
    hooks: { PreToolUse: [mine('guard')], Stop: [mine('sound'), mine('log')], SessionStart: [mine('memory')] },
    permissions: { deny: ['Read(.env)'], allow: ['Bash(ls:*)'], ask: ['Bash(git push:*)'] },
    model: 'opus',
  };
  const now = after(before);
  expect(Object.keys(now)).toEqual(['zeta', 'hooks', 'permissions', 'model']);
  expect(now.permissions).toEqual({ deny: ['Read(.env)'], allow: ['Bash(ls:*)', 'Bash(lgtm:*)', 'PowerShell(lgtm:*)'], ask: ['Bash(git push:*)'] });
  expect(Object.keys(now.hooks)).toEqual(['PreToolUse', 'Stop', 'SessionStart', 'PostToolUse']);
  expect(now.hooks.PreToolUse).toEqual(before.hooks.PreToolUse);
  expect(now.hooks.Stop.slice(0, 2)).toEqual(before.hooks.Stop);
  expect([commands(now.hooks.Stop), commands(now.hooks.SessionStart), commands(now.hooks.PostToolUse)]).toEqual([['sound', 'log', 'lgtm'], ['memory', 'lgtm'], ['lgtm', 'lgtm']]);
  expect(now.hooks.Stop[2].hooks[0]).toEqual({ type: 'command', command: 'node', args: expect.any(Array), asyncRewake: true, timeout: 604_800 });
  // Claude starts these only for a command of lgtm. On Windows it can use either tool, and one filter names one tool.
  expect(now.hooks.PostToolUse).toMatchObject([{ matcher: 'Bash|PowerShell', hooks: [{ if: 'Bash(lgtm *)' }, { if: 'PowerShell(lgtm *)' }] }]);
});

test('a second setup changes nothing, not even the form of the file', () => {
  const once = withLgtm('{"model":"opus"}').text;
  expect(withLgtm(once)).toEqual({ text: once, changes: [] });
  const compact = JSON.stringify(JSON.parse(once));
  expect(withLgtm(compact)).toEqual({ text: compact, changes: [] });
});

test('takes away only the rule for messages of Orca that lgtm added itself', () => {
  const allow = ['Bash(orca:*)', 'Bash(orca orchestration check:*)', 'Bash(orca orchestration send:*)', 'Bash(lgtm:*)'];
  expect(after({ permissions: { allow } }).permissions.allow).toEqual(['Bash(orca:*)', 'Bash(orca orchestration send:*)', 'Bash(lgtm:*)', 'PowerShell(lgtm:*)']);
  expect(withLgtm(JSON.stringify({ permissions: { allow } })).changes).toContain('removed the rule Bash(orca orchestration check:*)');
});

test('a hook of lgtm with other values is put right where it stands', () => {
  const other = { type: 'command', command: 'mine' };
  const [right] = after({}).hooks.Stop[0].hooks;
  // As from a copy of lgtm in another folder.
  const moved = { ...right, args: [...right.args.slice(0, -1), 'file:///old/lgtm/src/cli/listen.ts'], timeout: 5 };
  const now = after({ hooks: { Stop: [{ hooks: [moved, other] }, { hooks: [other] }] } });
  expect(now.hooks.Stop).toEqual([{ hooks: [right, other] }, { hooks: [other] }]);
  // One for Bash alone gets the one for PowerShell too, and stays the only group.
  const wanted = after({}).hooks.PostToolUse;
  expect(after({ hooks: { PostToolUse: [{ matcher: 'Bash', hooks: [wanted[0].hooks[0]] }] } }).hooks.PostToolUse).toEqual(wanted);
});

test('the hook says nothing and ends well when lgtm is gone, or is from before it could listen', () => {
  const { command, args }: Required<Hook> = after({}).hooks.Stop[0].hooks[0];
  const old = join(mkdtempSync(join(tmpdir(), 'lgtm-old-')), 'listen.ts');
  const run = () => spawnSync(command, [...args.slice(0, -1), pathToFileURL(old).href], { input: '{"session_id":"c1"}', encoding: 'utf8' });
  expect(run()).toMatchObject({ status: 0, stdout: '', stderr: '' });
  writeFileSync(old, 'export const other = 1;');
  expect(run()).toMatchObject({ status: 0, stdout: '', stderr: '' });
});

test.each(['{ broken', '{"permissions":{"allow":"all"}}', '{"hooks":{"Stop":{}}}', '[]'])('stops at settings it cannot read: %s', (text) => {
  expect(() => withLgtm(text)).toThrow();
});

/** Runs the real setup for a made-up computer. */
function setup(files: Record<string, string>, version = '2.1.358', own?: string) {
  const root = mkdtempSync(join(tmpdir(), 'lgtm-setup-'));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(root, name, '..'), { recursive: true });
    writeFileSync(join(root, name), text);
  }
  const run = () => {
    const child = spawn(process.execPath, [join(import.meta.dirname, '../../scripts/setup.ts'), '--no-link'], {
      env: { ...process.env, USERPROFILE: join(root, 'me'), HOME: join(root, 'me'), APPDATA: join(root, 'apps'), XDG_CONFIG_HOME: join(root, 'apps'), CLAUDE_CONFIG_DIR: own ? join(root, own) : '', LGTM_CLAUDE_VERSION: version },
    });
    let said = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => (said += data));
    return new Promise<{ code: number | null; said: string }>((resolve) => child.on('close', (code) => resolve({ code, said })));
  };
  return { run, at: (name: string) => join(root, name), read: (name: string) => readFileSync(join(root, name), 'utf8'), has: (name: string) => existsSync(join(root, name)) };
}
const PROFILE = (name: string) => `apps/orca/claude-profiles/${name}/home/settings.json`;

test.skipIf(process.platform === 'darwin')('setup writes to ~/.claude, to each profile of Orca and to your own folder, says what it did, and does nothing twice', async () => {
  const { run, read, has } = setup({ 'me/.claude/settings.json': '{"model":"opus"}', [PROFILE('one')]: '{"permissions":{"allow":["Bash(orca orchestration check:*)"]}}', [PROFILE('two')]: '\uFEFF{}', 'other/x': '' }, undefined, 'other');
  const { code, said } = await run();
  expect(code).toBe(0);
  for (const file of ['me/.claude/settings.json', PROFILE('one'), PROFILE('two'), 'other/settings.json']) {
    expect(read(file)).toContain('lgtm listen');
    expect(has(join(file, '../skills/lgtm/SKILL.md'))).toBe(true);
  }
  expect(JSON.parse(read('me/.claude/settings.json')).model).toBe('opus');
  expect(said.match(/added the hooks SessionStart, Stop, PostToolUse/g)).toHaveLength(4);
  expect(said.match(/removed the rule Bash\(orca orchestration check:\*\)/g)).toHaveLength(1);
  const before = read(PROFILE('one'));
  expect((await run()).said.match(/nothing to change/g)).toHaveLength(4);
  expect(read(PROFILE('one'))).toBe(before);
});

test.skipIf(process.platform === 'darwin')('setup changes nothing at all when one of the files is broken, or when Claude is too old', async () => {
  const broken = setup({ 'me/.claude/settings.json': '{}', [PROFILE('one')]: '{ broken' });
  expect(await broken.run()).toEqual({ code: 1, said: expect.stringMatching(/claude-profiles.*settings\.json/) });
  expect([broken.read('me/.claude/settings.json'), broken.has('me/.claude/skills')]).toEqual(['{}', false]);
  const old = setup({ 'me/.claude/settings.json': '{}' }, '2.1.256');
  expect(await old.run()).toEqual({ code: 1, said: expect.stringContaining('2.1.257') });
  expect(old.read('me/.claude/settings.json')).toBe('{}');
});

const MINE = 'me/.claude/settings.json';
test('setup stops at an empty file before it changes anything, because its settings may be lost', async () => {
  const { run, read, has } = setup({ [MINE]: '\uFEFF \n' });
  expect(await run()).toEqual({ code: 1, said: expect.stringMatching(/settings\.json: it is empty[\s\S]*Nothing was changed/) });
  expect([read(MINE), has('me/.claude/skills')]).toEqual(['\uFEFF \n', false]);
});

test('setup puts the new settings in the place of the old ones in one move, waits for a program that reads them, and keeps a backup', async () => {
  const { run, at, read } = setup({ [MINE]: '{"model":"opus"}' });
  // Windows refuses the move as long as this is open.
  const reader = openSync(at(MINE), 'r');
  const running = run();
  await expect.poll(() => existsSync(at('me/.claude/skills')), { timeout: 15_000 }).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 300));
  // A half of the new text would show here.
  expect(readFileSync(reader, 'utf8')).toBe('{"model":"opus"}');
  closeSync(reader);
  const { code, said } = await running;
  expect(code).toBe(0);
  expect(JSON.parse(read(MINE)).hooks.Stop).toHaveLength(1);
  expect(read(`${MINE}.before-lgtm`)).toBe('{"model":"opus"}');
  expect(said).toContain(`${at(MINE)}.before-lgtm`);
  expect(readdirSync(at('me/.claude')).sort()).toEqual(['settings.json', 'settings.json.before-lgtm', 'skills']);
});

// Only Windows refuses the move, so only there setup waits.
test.runIf(process.platform === 'win32')('a setting that you save while setup waits stays, and the backup has it too', async () => {
  const { run, at, read } = setup({ [MINE]: '{"model":"opus"}' });
  const reader = openSync(at(MINE), 'r');
  const running = run();
  await expect.poll(() => existsSync(at(`${MINE}.before-lgtm`)), { timeout: 15_000 }).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 300));
  writeFileSync(at(MINE), '{"model":"haiku"}');
  closeSync(reader);
  expect((await running).code).toBe(0);
  expect(JSON.parse(read(MINE))).toMatchObject({ model: 'haiku', hooks: { Stop: [{}] } });
  expect(read(`${MINE}.before-lgtm`)).toBe('{"model":"haiku"}');
});

test.runIf(process.platform === 'win32')('two setups at the same moment both end well, and the backup has the settings from before both', async () => {
  const skill = readFileSync(join(import.meta.dirname, '../../skill/lgtm/SKILL.md'), 'utf8');
  const { run, at, read } = setup({ [MINE]: '{"model":"opus"}', 'me/.claude/skills/lgtm/SKILL.md': skill });
  const reader = openSync(at(MINE), 'r');
  const running = [run(), run()];
  await expect.poll(() => existsSync(at(`${MINE}.before-lgtm`)), { timeout: 15_000 }).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 700));
  closeSync(reader);
  expect((await Promise.all(running)).map(({ code }) => code)).toEqual([0, 0]);
  expect(JSON.parse(read(MINE)).hooks.Stop).toHaveLength(1);
  expect(read(`${MINE}.before-lgtm`)).toBe('{"model":"opus"}');
  expect(readdirSync(at('me/.claude')).sort()).toEqual(['settings.json', 'settings.json.before-lgtm', 'skills']);
});

test.skipIf(process.platform === 'darwin')('setup goes on after a folder that it cannot change, and names that one at the end', async () => {
  const { run, at, read } = setup({ [MINE]: '{"model":"opus"}', [PROFILE('one')]: '{}' });
  chmodSync(at(MINE), 0o444);
  const { code, said } = await run();
  chmodSync(at(MINE), 0o666);
  expect(code).toBe(1);
  expect(read(MINE)).toBe('{"model":"opus"}');
  expect(JSON.parse(read(PROFILE('one'))).hooks.Stop).toHaveLength(1);
  expect(said).not.toMatch(/^\s+at /m);
  expect(said).toMatch(/could not set up .*[\\/]me[\\/]\.claude\. /);
});

test('a settings file that is a link stays one, and the file behind it changes', async ({ skip }) => {
  const { run, at, read } = setup({ 'me/dotfiles/claude.json': '{}', 'me/.claude/x': '' });
  try {
    symlinkSync(at('me/dotfiles/claude.json'), at(MINE));
  } catch {
    // Windows allows it only for an administrator or in its developer mode.
    skip();
  }
  expect((await run()).code).toBe(0);
  expect(lstatSync(at(MINE)).isSymbolicLink()).toBe(true);
  expect(JSON.parse(read('me/dotfiles/claude.json')).hooks.Stop).toHaveLength(1);
});

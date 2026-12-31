import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { withLgtm } from './claude-settings.ts';

const after = (settings: object) => JSON.parse(withLgtm(JSON.stringify(settings)).text);
const commands = (groups: { hooks: { command: string }[] }[]) => groups.flatMap(({ hooks }) => hooks.map(({ command }) => command));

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
  expect([commands(now.hooks.Stop), commands(now.hooks.SessionStart), commands(now.hooks.PostToolUse)]).toEqual([['sound', 'log', 'lgtm listen'], ['memory', 'lgtm listen'], ['lgtm listen', 'lgtm listen']]);
  expect(now.hooks.Stop[2].hooks[0]).toEqual({ type: 'command', command: 'lgtm listen', asyncRewake: true, timeout: 604_800 });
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
  const now = after({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'lgtm listen', timeout: 5 }, other] }, { hooks: [other] }] } });
  expect(now.hooks.Stop).toEqual([{ hooks: [{ type: 'command', command: 'lgtm listen', asyncRewake: true, timeout: 604_800 }, other] }, { hooks: [other] }]);
  // One for Bash alone gets the one for PowerShell too, and stays the only group.
  const wanted = after({}).hooks.PostToolUse;
  expect(after({ hooks: { PostToolUse: [{ matcher: 'Bash', hooks: [wanted[0].hooks[0]] }] } }).hooks.PostToolUse).toEqual(wanted);
});

test.each(['{ broken', '{"permissions":{"allow":"all"}}', '{"hooks":{"Stop":{}}}', '[]'])('stops at settings it cannot read: %s', (text) => {
  expect(() => withLgtm(text)).toThrow();
});

/** Runs the real setup for a made-up computer. */
function setup(files: Record<string, string>, version = '2.1.358', own?: string) {
  const root = mkdtempSync(join(tmpdir(), 'lgtm-setup-'));
  const write = (more: Record<string, string>) => {
    for (const [name, text] of Object.entries(more)) {
      mkdirSync(join(root, name, '..'), { recursive: true });
      writeFileSync(join(root, name), text);
    }
  };
  write(files);
  const run = () =>
    execFileSync(process.execPath, [join(import.meta.dirname, '../../scripts/setup.ts'), '--no-link'], {
      encoding: 'utf8', stdio: 'pipe',
      env: { ...process.env, USERPROFILE: join(root, 'me'), HOME: join(root, 'me'), APPDATA: join(root, 'apps'), XDG_CONFIG_HOME: join(root, 'apps'), CLAUDE_CONFIG_DIR: own ? join(root, own) : '', LGTM_CLAUDE_VERSION: version },
    });
  return { run, write, read: (name: string) => readFileSync(join(root, name), 'utf8'), has: (name: string) => existsSync(join(root, name)) };
}
const PROFILE = (name: string) => `apps/orca/claude-profiles/${name}/home/settings.json`;

test.skipIf(process.platform === 'darwin')('setup writes to ~/.claude, to each profile of Orca and to your own folder, says what it did, and does nothing twice', () => {
  const { run, read, has } = setup({ 'me/.claude/settings.json': '{"model":"opus"}', [PROFILE('one')]: '{"permissions":{"allow":["Bash(orca orchestration check:*)"]}}', [PROFILE('two')]: '\uFEFF{}', 'other/x': '' }, undefined, 'other');
  const said = run();
  for (const file of ['me/.claude/settings.json', PROFILE('one'), PROFILE('two'), 'other/settings.json']) {
    expect(read(file)).toContain('lgtm listen');
    expect(has(join(file, '../skills/lgtm/SKILL.md'))).toBe(true);
  }
  expect(JSON.parse(read('me/.claude/settings.json')).model).toBe('opus');
  expect(said.match(/added the hooks SessionStart, Stop, PostToolUse/g)).toHaveLength(4);
  expect(said.match(/removed the rule Bash\(orca orchestration check:\*\)/g)).toHaveLength(1);
  const before = read(PROFILE('one'));
  expect(run().match(/nothing to change/g)).toHaveLength(4);
  expect(read(PROFILE('one'))).toBe(before);
});

test.skipIf(process.platform === 'darwin')('setup changes nothing at all when one of the files is broken, or when Claude is too old', () => {
  const broken = setup({ 'me/.claude/settings.json': '{}', [PROFILE('one')]: '{ broken' });
  expect(broken.run).toThrow(/claude-profiles.*settings\.json/);
  expect([broken.read('me/.claude/settings.json'), broken.has('me/.claude/skills')]).toEqual(['{}', false]);
  const old = setup({ 'me/.claude/settings.json': '{}' }, '2.1.256');
  expect(old.run).toThrow(/2\.1\.257/);
  expect(old.read('me/.claude/settings.json')).toBe('{}');
});

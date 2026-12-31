import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeEach, expect, test } from 'vitest';
import { claudeFolder, modelInFile, readRoles } from './roles.ts';

let user: string;
let shop: string;
beforeEach(() => {
  user = mkdtempSync(join(tmpdir(), 'lgtm-claude-'));
  shop = mkdtempSync(join(tmpdir(), 'lgtm-shop-'));
});

function write(file: string, ...front: string[]) {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, ['---', ...front, '---', 'SECRET BODY'].join('\n'));
}
const mine = (file: string, ...front: string[]) => write(join(user, 'agents', file), ...front);
const roles = () => readRoles({ user, projects: { shop } });
const own = () => roles().filter(({ where }) => where !== 'built-in');

test('lists your agents, the agents of a project and the ones built into Claude, never their text', () => {
  mine('any-file-name.md', 'name: boss', 'description: Plays the manager', 'tools: Read, Grep');
  mine('deep/in/a/folder.md', 'name: tech-lead', 'description: Designs', 'model: opus');
  write(join(shop, '.claude/agents/db.md'), 'name: db', 'description: Knows the tables');
  expect(roles()).toEqual([
    { name: 'boss', description: 'Plays the manager', canRunCommands: false, where: 'user' },
    { name: 'tech-lead', description: 'Designs', canRunCommands: true, model: 'opus', where: 'user' },
    { name: 'db', description: 'Knows the tables', canRunCommands: true, where: 'project', projects: ['shop'] },
    { name: 'general-purpose', description: expect.any(String), canRunCommands: true, where: 'built-in' },
    { name: 'Explore', description: expect.any(String), canRunCommands: true, where: 'built-in' },
    { name: 'Plan', description: expect.any(String), canRunCommands: true, where: 'built-in' },
  ]);
  expect(JSON.stringify(roles())).not.toContain('SECRET');
});

// What "claude --agent" of version 2.1.358 gives an agent with each of these lines.
test.each([
  ['Read, Bash', true],
  ['Read Bash', true],
  ['[Read, Bash]', true],
  ['\n  - Read\n  - Bash', true],
  ['Read, Bash(git:*)', true],
  ['"*"', true],
  ['Read, BashOutput', false],
  ['read, bash', false],
  ['[]', false],
  ['', false],
])('with "tools: %s" an agent can run commands: %s', (tools, expected) => {
  mine('a.md', 'name: a', 'description: d', `tools: ${tools}`);
  expect(own()).toMatchObject([{ name: 'a', canRunCommands: expected }]);
});

test('an agent that is not allowed to use Bash can not run commands', () => {
  mine('a.md', 'name: a', 'description: d', 'disallowedTools: Write, Bash');
  expect(own()).toMatchObject([{ canRunCommands: false }]);
});

test('a description that is not correct YAML is read like Claude reads it', () => {
  mine('a.md', 'name: "a"', 'description: Use this: it works', 'tools: Read');
  expect(own()).toEqual([{ name: 'a', description: 'Use this: it works', canRunCommands: false, where: 'user' }]);
});

test('a file with Windows line ends and a byte order mark is read', () => {
  mkdirSync(join(user, 'agents'));
  writeFileSync(join(user, 'agents/a.md'), '\uFEFF---\r\nname: a\r\ndescription: d\r\ntools: Read\r\n---\r\nbody');
  expect(own()).toMatchObject([{ name: 'a', description: 'd', canRunCommands: false }]);
});

test.each([
  ['no name', ['description: d']],
  ['no description', ['name: a']],
  ['a space in its name', ['name: two words', 'description: d']],
  ['a name that would change the command', ['name: "a&&del"', 'description: d']],
  ['a name that looks like an option', ['name: -p', 'description: d']],
  ['the name of a plugin agent', ['name: tools:a', 'description: d']],
  ['a word that means your terminal in a team', ['name: main', 'description: d']],
  ['a word that means lgtm in a team', ['name: lgtm', 'description: d']],
  ['a word that means you in a team', ['name: you', 'description: d']],
])('an agent with %s is left out, because it can not start', (_name, front) => {
  mine('a.md', ...front);
  mine('b.md', 'name: b', 'description: d');
  expect(own().map(({ name }) => name)).toEqual(['b']);
});

test('files that can not be read are skipped, and missing folders are fine', () => {
  mkdirSync(join(user, 'agents/folder.md'), { recursive: true });
  writeFileSync(join(user, 'agents/plain.md'), 'no front part');
  writeFileSync(join(user, 'agents/notes.txt'), '---\nname: notes\ndescription: d\n---\n');
  mine('b.md', 'name: b', 'description: d');
  expect(own().map(({ name }) => name)).toEqual(['b']);
  expect(readRoles({ user: join(user, 'nope'), projects: { gone: join(user, 'gone') } }).map(({ where }) => where)).toEqual(['built-in', 'built-in', 'built-in']);
});

test('an agents folder that is a link is followed, as in the profiles of Orca', () => {
  write(join(shop, 'real/a.md'), 'name: a', 'description: d');
  symlinkSync(join(shop, 'real'), join(user, 'agents'), 'junction');
  expect(own().map(({ name }) => name)).toEqual(['a']);
});

test('the same name in two places is one row, and a project agent says which projects have it', () => {
  const other = mkdtempSync(join(tmpdir(), 'lgtm-other-'));
  mine('a.md', 'name: a', 'description: yours');
  mine('plan.md', 'name: Plan', 'description: my own Plan', 'tools: Read');
  write(join(shop, '.claude/agents/a.md'), 'name: a', 'description: of the shop', 'tools: Read');
  for (const folder of [shop, other]) write(join(folder, '.claude/agents/db.md'), 'name: db', 'description: d');
  const all = readRoles({ user, projects: { shop, other } });
  expect(all.filter(({ name }) => name === 'a')).toEqual([{ name: 'a', description: 'of the shop', canRunCommands: false, where: 'project' }]);
  expect(all.filter(({ name }) => name === 'db')).toMatchObject([{ where: 'project', projects: ['shop', 'other'] }]);
  expect(all.filter(({ name }) => name === 'Plan')).toMatchObject([{ where: 'user', description: 'my own Plan' }]);
});

test('the model is the one in the file that Claude takes in that folder', () => {
  mine('a.md', 'name: a', 'description: d', 'model: opus');
  mine('b.md', 'name: b', 'description: d', 'model: inherit');
  mine('c.md', 'name: c', 'description: d');
  write(join(shop, '.claude/agents/a.md'), 'name: a', 'description: d', 'model: haiku');
  const model = (name: string, folder = shop) => modelInFile(name, { user, folder });
  expect([model('a'), model('a', user), model('b'), model('c'), model('Plan')]).toEqual(['haiku', 'opus', null, null, null]);
});

test('an agent of two projects has a model here only when both name the same one', () => {
  const other = mkdtempSync(join(tmpdir(), 'lgtm-other-'));
  for (const [folder, model] of [[shop, 'opus'], [other, 'haiku']]) {
    write(join(folder!, '.claude/agents/same.md'), 'name: same', 'description: d', 'model: opus');
    write(join(folder!, '.claude/agents/differ.md'), 'name: differ', 'description: d', `model: ${model}`);
  }
  const all = readRoles({ user, projects: { shop, other } });
  expect(all.find(({ name }) => name === 'same')?.model).toBe('opus');
  expect(all.find(({ name }) => name === 'differ')).not.toHaveProperty('model');
});

test('the Claude folder is the one Claude itself uses', () => {
  expect(claudeFolder({ CLAUDE_CONFIG_DIR: 'D:/claude' }, 'C:/Users/me')).toBe('D:/claude');
  expect(claudeFolder({ CLAUDE_CONFIG_DIR: 'C:\\Users\\me\\AppData\\Roaming\\orca\\claude-profiles\\1\\home' }, 'C:/Users/me')).toBe(join('C:/Users/me', '.claude'));
  expect(claudeFolder({ CLAUDE_CONFIG_DIR: '' }, 'C:/Users/me')).toBe(join('C:/Users/me', '.claude'));
  expect(claudeFolder({}, 'C:/Users/me')).toBe(join('C:/Users/me', '.claude'));
});

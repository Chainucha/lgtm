import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, test } from 'vitest';
import { FileMistake, findProject, type ProjectFile, readSettings, type Settings, withGeneral } from './files.ts';
import { followSettings, readGeneralFile, readProjectFile, saveGeneral, saveProject } from './settings.ts';
import { FileChanged, WrongValues } from './whole-file.ts';

const SHOP = `# The shop
name: shop
folder: C:/code/shop
team: build
checks:
  - name: Types
    run: npx next typegen && npx tsc --noEmit
    minutes: 10
  # Slow on Mondays
  - name: Lint
    run: npm run lint # with the cache
  - name: Tests
    run: npm test -- --reporter=default --reporter=junit
      --outputFile.junit={results}
    minutes: 10
  # - name: Old check
  #   run: npm run old
env_files: leave
site:
  run: node C:/code/sites/shop.ts {port}
  address: http://localhost:3123
risky:
  # Ask me first
  - name: Changes the database
    files: ["db/migrations/**", src/db/migrate.ts, scripts/migrate.ts]
    database: true
  - name: Changes who can sign in
    files: [src/proxy.ts, src/services/moderator-auth.ts, src/app/mod/session.ts, src/app/mod/sign-in/actions.ts]
  - name: Changes where the check is called
    files: ["src/**/!(session|*.test).{ts,tsx}"]   # session.ts belongs to the rule above
    lines: 'requireModerator|currentModerator'
`;
const GENERAL = `# lgtm only reads this folder.
wiki: C:\\notes\\wiki
# Your own account may come in.
tailscale: true
`;

let home: string;
const shopFile = () => join(home, 'projects/shop.yaml');
const generalFile = () => join(home, 'settings.yaml');
const anything = () => {};
/** Saves a changed copy of the project and gives back the new file. */
function change(edit: (project: ProjectFile) => void): string {
  const { version, project } = readProjectFile(home, 'shop');
  const wanted = structuredClone(project!);
  edit(wanted);
  saveProject(home, 'shop', version, wanted, anything);
  expect(findProject(home, 'shop')).toEqual(withGeneral(wanted, readSettings(home)));
  return readFileSync(shopFile(), 'utf8');
}
function changeGeneral(edit: (settings: Settings) => void): string {
  const { version, settings } = readGeneralFile(home);
  const wanted = structuredClone(settings!);
  edit(wanted);
  saveGeneral(home, version, wanted, anything);
  expect(readSettings(home)).toEqual(wanted);
  return readFileSync(generalFile(), 'utf8');
}
const problemsOf = (work: () => unknown) => {
  try {
    work();
  } catch (error) {
    if (error instanceof WrongValues) return error.problems;
    throw error;
  }
  return [];
};

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-settings-'));
  mkdirSync(join(home, 'projects'));
  writeFileSync(shopFile(), SHOP);
});

test('a saved change in a project touches only its own line', () => {
  const after = change((project) => {
    project.checks[1]!.run = 'npm run lint:all';
    project.risky![0]!.database = false;
  });
  // The YAML library puts one space before a comment.
  expect(after).toBe(SHOP.replace('npm run lint #', 'npm run lint:all #').replace('database: true', 'database: false').replace(']   #', '] #'));
});

test('saving a project as it is writes nothing', () => {
  change(() => {});
  expect(readFileSync(shopFile(), 'utf8')).toBe(SHOP);
});

test('a default that the file leaves out is not written, and one you change is', () => {
  const after = change((project) => void (project.merge = 'hand'));
  expect(after).toMatch(/\nmerge: hand\n$/);
  expect(after.match(/minutes/g)).toHaveLength(2);
  expect(after.match(/database:/g)).toHaveLength(1);
});

test('a check that moves or gets another name takes its comments along', () => {
  const after = change(({ checks }) => {
    checks[1]!.name = 'Lint all';
    checks.unshift(checks.splice(1, 1)[0]!);
  });
  expect(after).toContain('checks:\n  # Slow on Mondays\n  - name: Lint all\n    run: npm run lint # with the cache\n  - name: Types\n');
  expect(after).toContain('--reporter=junit\n      --outputFile.junit={results}\n    minutes: 10\n  # - name: Old check\n  #   run: npm run old\nenv_files: leave\n');
});

test('a check that gets another name and other minutes at once keeps its comments, and a new one in its place gets none', () => {
  const after = change(({ checks }) => void Object.assign(checks[1]!, { name: 'Lint all', minutes: 3 }));
  expect(after).toContain('  # Slow on Mondays\n  - name: Lint all\n    run: npm run lint # with the cache\n    minutes: 3\n');
  writeFileSync(shopFile(), SHOP);
  expect(change(({ checks }) => void (checks[1] = { name: 'Links', run: 'npm run links', minutes: 10 }))).not.toMatch(/Mondays|with the cache/);
});

test('what the file writes out without need stays when something else changes', () => {
  const written = `${SHOP.replace('    run: npm run lint #', '    once: false # it is fast\n    run: npm run lint #')}scripts: [] # nothing, on purpose\n`;
  writeFileSync(shopFile(), written);
  const { version, project } = readProjectFile(home, 'shop');
  const { scripts: _, ...wanted } = structuredClone(project!);
  delete wanted.checks[1]!.once;
  saveProject(home, 'shop', version, { ...wanted, name: 'shop 2' }, anything);
  expect(readFileSync(shopFile(), 'utf8').replace('] #', ']   #')).toBe(written.replace('name: shop\n', 'name: shop 2\n'));
});

test('a comment at the end of the checks stays at their end when a check is added', () => {
  writeFileSync(shopFile(), SHOP.replace('  # - name: Old check', '    # the slow one\n  # - name: Old check'));
  const after = change(({ checks }) => void checks.push({ name: 'New', run: 'npm run new', minutes: 5 }));
  expect(after).toContain('    # the slow one\n  - name: New\n    run: npm run new\n    minutes: 5\n  # - name: Old check\n  #   run: npm run old\nenv_files: leave\n');
});

test('two checks with the same name stay two checks', () => {
  writeFileSync(shopFile(), SHOP.replace('name: Types', 'name: Lint'));
  const after = change(({ checks }) => void (checks[1]!.minutes = 5));
  expect(after).toContain('run: npm run lint # with the cache\n    minutes: 5\n');
  expect(after).toContain('--noEmit\n    minutes: 10\n');
});

test('no comment is lost in any order of the rules', () => {
  const comments = SHOP.match(/#.*/g)!.toSorted();
  for (const order of [[0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
    writeFileSync(shopFile(), SHOP);
    const after = change((project) => void (project.risky = order.map((at) => project.risky![at]!)));
    expect(after.match(/#.*/g)!.toSorted()).toEqual(comments);
    expect(after).toMatch(/# Ask me first\n {2}- name: Changes the database/);
  }
});

test('files of a rule can be added and removed, on one line or on many', () => {
  const inline = change((project) => void project.risky![2]!.files.push('src/new.ts'));
  expect(inline).toContain('files: ["src/**/!(session|*.test).{ts,tsx}", src/new.ts] # session.ts');
  writeFileSync(shopFile(), 'name: s\nfolder: C:/s\nteam: build\nrisky:\n  - name: DB\n    files:\n      # the tables\n      - db/** # all\n      # the script\n      - "src/migrate.ts"\n    database: true\n');
  expect(change((project) => void (project.risky![0]!.files = ['src/migrate.ts', 'x.ts', 'db/**']))).toContain(
    'files:\n      # the script\n      - "src/migrate.ts"\n      - x.ts\n      # the tables\n      - db/** # all\n    database: true\n',
  );
});

test('an optional field that you clear leaves the file, and only that one', () => {
  const after = change((project) => {
    delete project.site;
    delete project.risky![2]!.lines;
  });
  expect(after).toBe(SHOP.replace(/site:\n.*\n.*\n/, '').replace(/ {4}lines:.*\n/, '').replace(']   #', '] #'));
});

test('a value that is used in several places of a project is never changed in all of them', () => {
  const shared = 'name: s\nfolder: C:/s\nteam: build\nchecks:\n  - { name: A, run: &r npm test }\n  - { name: B, run: *r }\n';
  writeFileSync(shopFile(), shared);
  expect(() => change(({ checks }) => void (checks[0]!.run = 'npm run a'))).toThrow("lgtm can't change without losing something");
  expect(readFileSync(shopFile(), 'utf8')).toBe(shared);
});

test('a project file with Windows line ends keeps them', () => {
  writeFileSync(shopFile(), SHOP.replaceAll('\n', '\r\n'));
  const after = change((project) => void (project.merge = 'hand'));
  expect(after.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
});

test('a project file that changed or went away after the page read it is not written', () => {
  const { version, project } = readProjectFile(home, 'shop');
  const byHand = `${SHOP}# one more note\n`;
  writeFileSync(shopFile(), byHand);
  const save = () => saveProject(home, 'shop', version, { ...project!, merge: 'hand' }, anything);
  expect(save).toThrow(FileChanged);
  expect(save).toThrow('shop.yaml changed after the page read it');
  expect(readFileSync(shopFile(), 'utf8')).toBe(byHand);
  rmSync(shopFile());
  expect(save).toThrow(FileChanged);
  expect(existsSync(shopFile())).toBe(false);
});

test('a project file with a mistake is not written by a save', () => {
  const broken = SHOP.replace('team: build', 'taem: build');
  writeFileSync(shopFile(), broken);
  const { version, project, problem } = readProjectFile(home, 'shop');
  expect(project).toBeNull();
  expect(problem).toContain('taem');
  expect(() => saveProject(home, 'shop', version, { name: 's', folder: 'C:/code/shop', team: 'build' }, anything)).toThrow(FileMistake);
  expect(readFileSync(shopFile(), 'utf8')).toBe(broken);
});

test('the general settings keep their comments, and a cleared wiki leaves the file', () => {
  writeFileSync(generalFile(), GENERAL);
  expect(changeGeneral((settings) => void (settings.agents_at_once = 4))).toBe(`${GENERAL}agents_at_once: 4\n`);
  const cleared = changeGeneral((settings) => void delete settings.wiki);
  expect(cleared).toBe('# Your own account may come in.\ntailscale: true\nagents_at_once: 4\n');
});

test('a cleared wiki takes its own comment along, and not the heading of the file', () => {
  writeFileSync(generalFile(), `# My settings\n\n${GENERAL}`);
  expect(changeGeneral((settings) => void delete settings.wiki)).toBe('# My settings\n\n# Your own account may come in.\ntailscale: true\n');
  writeFileSync(generalFile(), '# My settings\n\n# Notes\nwiki: C:/notes\n');
  expect(changeGeneral((settings) => void delete settings.wiki)).toContain('# My settings');
});

test('a settings file with only comments in it can be filled', () => {
  writeFileSync(generalFile(), '# wiki: C:/notes\n');
  expect(changeGeneral((settings) => void (settings.lessons_after = 3))).toMatch(/^# wiki: C:\/notes\n\s*lessons_after: 3\n$/);
});

test('the first save makes settings.yaml with only what is not a default', () => {
  expect(readGeneralFile(home)).toMatchObject({ version: null, settings: { agents_at_once: 2 }, problem: null });
  saveGeneral(home, null, {}, anything);
  expect(existsSync(generalFile())).toBe(false);
  expect(changeGeneral((settings) => void (settings.agents_at_once = 3))).toBe('agents_at_once: 3\n');
  expect(readdirSync(home).toSorted()).toEqual(['projects', 'settings.yaml']);
});

test('a settings.yaml that appeared after the page looked is not written', () => {
  const { settings } = readGeneralFile(home);
  writeFileSync(generalFile(), GENERAL);
  for (const agents_at_once of [2, 3]) expect(() => saveGeneral(home, null, { ...settings!, agents_at_once }, anything)).toThrow(FileChanged);
  expect(readFileSync(generalFile(), 'utf8')).toBe(GENERAL);
});

test.each([
  [{ agents_at_once: 0 }, ['agents_at_once'], 'use a whole number, 1 or more'],
  [{ agents_at_once: 1.5 }, ['agents_at_once'], 'use a whole number, 1 or more'],
  [{ silent_minutes: 0 }, ['silent_minutes'], 'use a number above 0'],
  [{ lessons_after: 'many' }, ['lessons_after'], 'use a whole number, 1 or more'],
  [{ wiki: ' ' }, ['wiki'], 'must not be empty'],
  [{ compact_at: 99_999 }, ['compact_at'], 'use a whole number of tokens, from 100000 to 1000000'],
  [{ compact_at: 200_000.5 }, ['compact_at'], 'use a whole number of tokens, from 100000 to 1000000'],
  [{ compact_at: 100_000_000 }, ['compact_at'], 'use a whole number of tokens, from 100000 to 1000000'],
  // Somebody meant 15 million.
  [{ token_limit: 15 }, ['token_limit'], 'use a whole number of tokens, from 100000 to 1000000000'],
  [{ token_limit: 0 }, ['token_limit'], 'use a whole number of tokens, from 100000 to 1000000000'],
])('the general settings %j are refused in plain words', (settings, path, message) => {
  expect(problemsOf(() => saveGeneral(home, null, settings, anything))).toEqual([{ path, message }]);
  expect(existsSync(generalFile())).toBe(false);
});

test('an edit of settings.yaml counts at the next question', () => {
  const settings = followSettings(home);
  expect(settings.now()).toMatchObject({ agents_at_once: 2, tailscale: false });
  writeFileSync(generalFile(), 'agents_at_once: 5\ntailscale: true\n');
  expect(settings.now().agents_at_once).toBe(5);
  expect(settings.tailscale()).toBe(true);
  rmSync(generalFile());
  expect(settings.now().agents_at_once).toBe(2);
});

test('a settings.yaml that did not change is not read again', () => {
  writeFileSync(generalFile(), 'agents_at_once: 5\n');
  const settings = followSettings(home);
  expect(settings.now()).toBe(settings.now());
});

test('a mistake in settings.yaml stops the start, and later keeps the last good values but closes Tailscale', () => {
  writeFileSync(generalFile(), 'agents_at_once: many\n');
  const settings = followSettings(home);
  for (let i = 0; i < 2; i++) expect(() => settings.now()).toThrow('line 1: agents_at_once: use a whole number, 1 or more');
  expect(settings.tailscale()).toBe(false);

  writeFileSync(generalFile(), 'agents_at_once: 5\ntailscale: true\n');
  expect(settings.now().agents_at_once).toBe(5);
  writeFileSync(generalFile(), 'agents_at_once: 6\ntailscale: yes please\n');
  for (let i = 0; i < 2; i++) {
    expect(settings.now()).toMatchObject({ agents_at_once: 5, tailscale: true });
    expect(settings.tailscale()).toBe(false);
  }
  writeFileSync(generalFile(), 'agents_at_once: 6\ntailscale: true\n');
  expect(settings.now().agents_at_once).toBe(6);
  expect(settings.tailscale()).toBe(true);
});

test('the list of models begins with three, and a changed order is saved from the cheapest to the strongest', () => {
  expect(readSettings(home).models).toEqual(['haiku', 'sonnet', 'opus']);
  expect(changeGeneral((settings) => void (settings.models = ['sonnet', 'claude-opus-5-6']))).toBe('models:\n  - sonnet\n  - claude-opus-5-6\n');
  expect(changeGeneral((settings) => void settings.models.unshift('haiku'))).toBe('models:\n  - haiku\n  - sonnet\n  - claude-opus-5-6\n');
});

test.each([
  ['--dangerously-skip-permissions'], ['opus --bg'], ['opus\n'.repeat(2)], ['opus&calc'], ['"opus"'], [''],
])('"%s" is no name of a model', (name) => {
  const settings = { ...readSettings(home), models: ['haiku', name] };
  expect(problemsOf(() => saveGeneral(home, null, settings, anything)).map(({ path }) => path)).toContainEqual(['models', 1]);
});

test('the list of models has at least one, and none of them twice', () => {
  for (const models of [[], ['opus', 'opus']]) {
    expect(problemsOf(() => saveGeneral(home, null, { ...readSettings(home), models }, anything)).map(({ path }) => path)).toEqual([['models']]);
  }
});

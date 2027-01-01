import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, expect, test } from 'vitest';
import { quick, type Team } from '../core/loop.ts';
import { READY_MADE } from '../core/ready-made.ts';
import { addReadyMadeTeams, FileMistake, readTeam } from './files.ts';
import { readTeamFiles, removeTeam, resetTeam, saveTeam } from './teams.ts';
import { FileChanged, WrongValues } from './whole-file.ts';

const MINE = `# My way of working

name: Mine # short
adviser: false

# The steps, top to bottom
steps:
  # Plan first, always
  - id: plan # never change this id
    who: tech-lead
    name: 'Plan'
    # A plan is one page
    hands_over: A plan
    # end of the plan

  # The work itself
  - id: do
    name: Do
    who: main
    hands_over: >-
      The change,
      on its own branch
    tries: 3 # it often needs one more

  # This is me
  - { id: you, name: You check, who: you, hands_over: Your yes, if_fails: do } # my part
# The end
`;

let home: string;
const fileOf = (id: string) => join(home, 'teams', `${id}.yaml`);
const read = (id: string) => readFileSync(fileOf(id), 'utf8');
const versionOf = (id: string) => readTeamFiles(home).find((team) => team.id === id)!.version;
const save = (id: string, team: unknown, version: string | null = versionOf(id)) => saveTeam(home, id, version, team);
/** Saves a changed copy of a team and gives back the new file. */
function change(id: string, edit: (team: Team) => void): string {
  const team = structuredClone(readTeam(home, id));
  edit(team);
  save(id, team);
  expect(readTeam(home, id)).toEqual(team);
  return read(id);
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
  home = mkdtempSync(join(tmpdir(), 'lgtm-teams-'));
  addReadyMadeTeams(home);
  writeFileSync(fileOf('mine'), MINE);
});

test('a saved change touches only its own line', () => {
  // The YAML library puts long text on one line and an empty line above the last comment, once.
  const tidy = MINE.replace('The change,\n      on its own branch', 'The change, on its own branch').replace('\n# The end', '\n\n# The end');
  const after = change('mine', (team) => {
    team.name = 'Ours';
    team.steps[1]!.tries = 4;
    team.steps[2]!.name = 'I look';
  });
  expect(after).toBe(tidy.replace('name: Mine', 'name: Ours').replace('tries: 3', 'tries: 4').replace('name: You check', 'name: I look'));
  expect(change('mine', (team) => {
    team.name = 'Mine';
    team.steps[1]!.tries = 3;
    team.steps[2]!.name = 'You check';
  })).toBe(tidy);
});

test('a moved step takes its comments and its order of keys along', () => {
  const after = change('mine', ({ steps }) => {
    steps[2]!.if_fails = 'plan';
    steps.unshift(steps.splice(1, 1)[0]!);
  });
  const [doing, planning] = [after.indexOf('# The work itself'), after.indexOf('# Plan first, always')];
  expect(doing).toBeGreaterThan(after.indexOf('# The steps'));
  expect(planning).toBeGreaterThan(doing);
  expect(after.slice(doing, planning)).toMatch(/^# The work itself\n {2}- id: do\n {4}name: Do\n[\s\S]*tries: 3 # it often needs one more\n/);
  expect(after.slice(planning)).toMatch(/^# Plan first, always\n {2}- id: plan # never change this id\n {4}who: tech-lead\n {4}name: 'Plan'\n {4}# A plan is one page\n {4}hands_over: A plan\n {4}# end of the plan\n/);
  expect(after).toMatch(/# This is me\n {2}- \{ id: you.*\} # my part\n/);
  expect(after).toMatch(/^# My way of working\n\nname: Mine # short\n/);
  expect(after).toContain('# The end');
});

test('a comment beside "steps:" stays there when the first step moves', () => {
  writeFileSync(fileOf('mine'), MINE.replace('steps:', 'steps: # in this order'));
  const after = change('mine', ({ steps }) => {
    steps[2]!.if_fails = 'plan';
    steps.unshift(steps.splice(1, 1)[0]!);
  });
  expect(after).toMatch(/steps:\s+# in this order\n\s*# The work itself\n {2}- id: do/);
});

test('the comment at the end of the file stays at the end when the last step moves', () => {
  writeFileSync(fileOf('last'), 'name: L\nsteps:\n  - { id: do, name: Do, who: main, hands_over: x }\n  - { id: you, name: You, who: you, hands_over: y, if_fails: do }\n  - id: review\n    name: Review\n    who: main\n    hands_over: z\n    # about the review\n# The end\n');
  const after = change('last', ({ steps }) => void steps.unshift(steps.pop()!));
  expect(after.indexOf('# about the review')).toBeLessThan(after.indexOf('id: do'));
  expect(after.trimEnd()).toMatch(/# The end$/);
});

test('no comment is lost in any order of the steps', () => {
  const comments = MINE.match(/#.*/g)!.toSorted();
  writeFileSync(fileOf('loose'), MINE.replace('who: you, hands_over: Your yes, if_fails: do', 'who: main, hands_over: x').replace(/\n# The end/, '\n  - { id: me, name: Me, who: you, hands_over: y, if_fails: do }\n# The end'));
  const start = read('loose');
  for (const order of [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]]) {
    writeFileSync(fileOf('loose'), start);
    const after = change('loose', (team) => {
      team.steps = [...order.map((at) => team.steps[at]!), team.steps[3]!];
      team.name = order.join();
    });
    expect(after.match(/#.*/g)!.toSorted()).toEqual(comments);
  }
});

test('a step of an agent can have a model, and only that step gets a line', () => {
  const after = change('mine', ({ steps }) => void (steps[0]!.model = 'claude-opus-5-6'));
  expect(after).toContain('hands_over: A plan\n    model: claude-opus-5-6\n');
  expect(after.match(/model:/g)).toHaveLength(1);
  expect(change('mine', ({ steps }) => void delete steps[0]!.model)).not.toContain('model');
});

test.each([
  [0, 'opus --bg', 'steps.0.model'],
  [0, '--bg', 'steps.0.model'],
  [1, 'opus', 'steps.1.model'],
  [2, 'opus', 'steps.2.model'],
])('step %i can not have the model "%s"', (at, model, path) => {
  const team = readTeam(home, 'mine');
  team.steps[at]!.model = model;
  expect(problemsOf(() => save('mine', team)).map((problem) => problem.path.join('.'))).toEqual([path]);
  expect(read('mine')).toBe(MINE);
});

test('steps can be added and removed, and a field that is taken out leaves the file', () => {
  const after = change('mine', (team) => {
    team.steps.splice(0, 1);
    team.steps.splice(1, 0, { id: 'step-1', name: 'Check', who: 'lgtm', hands_over: 'Proof', extra: 'Look: twice # really', if_fails: 'do', tries: 2 });
  });
  expect(after).not.toContain('Plan');
  expect(after).toContain('# The work itself');
  expect(change('mine', ({ steps }) => {
    delete steps[1]!.extra;
    delete steps[1]!.if_fails;
  })).not.toContain('really');
});

test('saving what is already there writes nothing', () => {
  save('mine', readTeam(home, 'mine'));
  expect(read('mine')).toBe(MINE);
});

test('a file with Windows line ends keeps them', () => {
  writeFileSync(fileOf('mine'), MINE.replaceAll('\n', '\r\n'));
  const after = change('mine', (team) => void (team.name = 'Ours'));
  expect(after.replaceAll('\r\n', '')).not.toMatch(/[\r\n]/);
  expect(after).toContain('# This is me\r\n');
});

test('a file that changed after the page read it is not overwritten', () => {
  const version = versionOf('mine');
  const team = { ...readTeam(home, 'mine'), name: 'From the page' };
  const byHand = `${MINE}# one more note\n`;
  writeFileSync(fileOf('mine'), byHand);
  expect(() => save('mine', team, version)).toThrow(FileChanged);
  expect(read('mine')).toBe(byHand);
  save('mine', team);
  expect(read('mine')).toContain('# one more note');
  expect(() => save('gone', team, version)).toThrow(FileChanged);
  expect(existsSync(fileOf('gone'))).toBe(false);
});

test('a new team never replaces one that exists', () => {
  const team = quick(READY_MADE.build!);
  save('docs', { ...team, name: 'Docs' }, null);
  expect(readTeam(home, 'docs')).toEqual({ ...team, name: 'Docs' });
  expect(() => save('docs', { ...team, name: 'Other' }, null)).toThrow(FileChanged);
  expect(() => save('mine', { ...team, name: 'Other' }, null)).toThrow(FileChanged);
  expect(read('mine')).toBe(MINE);
  expect(readTeam(home, 'docs').name).toBe('Docs');
});

const you = { id: 'you', name: 'You', who: 'you', hands_over: 'y', if_fails: 'do' };
const work = { id: 'do', name: 'Do', who: 'main', hands_over: 'x' };
test('rounds can be added, changed and taken out, and the comments stay', () => {
  const team: Team = READY_MADE.build!;
  save('docs', team, null);
  const before = read('docs');
  const after = change('docs', (one) => { one.loop = 5; });
  expect(after).toContain('loop: 5');
  expect(change('docs', (one) => { one.loop = 3; })).toContain('loop: 3');
  expect(change('docs', (one) => { one.loop = 'auto'; })).toContain('loop: auto');
  expect(readTeam(home, 'docs').loop).toBe('auto');
  expect(change('docs', (one) => { delete one.loop; })).toBe(before);
});

test.each([
  ['a step that goes back to nothing', { name: 'T', steps: [{ ...work, if_fails: 'nope' }, you] }, ['steps', 0, 'if_fails'], '"nope" is not an earlier step'],
  ['an empty name', { name: ' ', steps: [work, you] }, ['name'], 'must not be empty'],
  ['a missing name', { steps: [work, you] }, ['name'], 'must be text'],
  ['no steps', { name: 'T', steps: [] }, ['steps'], 'needs at least one step'],
  ['too many tries', { name: 'T', steps: [{ ...work, tries: 9 }, you] }, ['steps', 0, 'tries'], 'use a whole number, 1 to 5'],
  ['no tries', { name: 'T', steps: [{ ...work, tries: 0 }, you] }, ['steps', 0, 'tries'], 'use a whole number, 1 to 5'],
  ['too many rounds', { name: 'T', loop: 21, steps: [work, you] }, ['loop'], 'use a whole number, 1 to 20, or auto'],
  ['rounds in other words', { name: 'T', loop: 'always', steps: [work, you] }, ['loop'], 'use a whole number, 1 to 20, or auto'],
  ['a step id with a slash', { name: 'T', steps: [{ ...work, id: 'a/b' }, you] }, ['steps', 0, 'id'], 'use only small letters, numbers and dashes'],
  ['your step without a way back', { name: 'T', steps: [work, { ...you, if_fails: undefined }] }, ['steps', 1, 'if_fails'], 'say which step makes the changes you ask for'],
])('%s is refused, and nothing is written', (_name, team, path, message) => {
  expect(problemsOf(() => save('mine', team))).toEqual([{ path, message }]);
  expect(problemsOf(() => save('new', team, null))).toEqual([{ path, message }]);
  expect(read('mine')).toBe(MINE);
  expect(existsSync(fileOf('new'))).toBe(false);
});

test('a file where your step has no way back can still be read', () => {
  writeFileSync(fileOf('old'), 'name: Old\nsteps:\n  - { id: do, name: Do, who: main, hands_over: x }\n  - { id: you, name: You, who: you, hands_over: y }\n');
  expect(readTeamFiles(home).find(({ id }) => id === 'old')).toMatchObject({ team: { name: 'Old' }, problem: null });
});

test.each(['../escaped', '..', '../projects/shop', 'a/b', 'a\\b', 'C:x', 'Build', 'a.b', '', 'a\0b', 'a'.repeat(61)])('the id %j never reaches a file', (id) => {
  mkdirSync(join(home, 'projects'));
  writeFileSync(join(home, 'projects/shop.yaml'), 'name: Shop\n');
  writeFileSync(join(home, 'escaped.yaml'), 'name: Outside\n');
  const before = readdirSync(home, { recursive: true });
  for (const work of [() => save(id, READY_MADE.build, null), () => save(id, READY_MADE.build, 'v'), () => resetTeam(home, id, null), () => removeTeam(home, id)]) {
    expect(problemsOf(work)).toMatchObject([{ path: ['id'] }]);
  }
  expect(readdirSync(home, { recursive: true })).toEqual(before);
});

test('broken files are listed with their problem, next to the good ones', () => {
  writeFileSync(fileOf('bad'), 'name: Bad\nsteps:\n  - id: do\n    name: Do: it\n');
  writeFileSync(fileOf('worse'), 'name: *nothing\n');
  writeFileSync(join(home, 'teams/My Team.yaml'), MINE);
  writeFileSync(join(home, 'teams/notes.txt'), 'x');
  mkdirSync(join(home, 'teams/folder.yaml'));
  const teams = Object.fromEntries(readTeamFiles(home).map((team) => [team.id, team]));
  expect(Object.keys(teams)).toEqual(['My Team', 'bad', 'build', 'design', 'folder', 'mine', 'research', 'worse']);
  expect(teams.bad).toMatchObject({ team: null, problem: expect.stringContaining('line 4:') });
  expect(teams.worse).toMatchObject({ team: null, problem: expect.stringContaining('worse.yaml') });
  expect(teams['My Team']).toMatchObject({ team: null, problem: expect.stringContaining('small letters') });
  expect(teams.folder).toMatchObject({ team: null, problem: expect.any(String) });
  expect(teams.mine).toMatchObject({ team: { name: 'Mine' }, problem: null });
});

test('a file that is not YAML is not touched by a save', () => {
  const broken = '# my notes\nname: Bad: worse\n';
  writeFileSync(fileOf('bad'), broken);
  expect(() => save('bad', READY_MADE.build)).toThrow(FileMistake);
  expect(read('bad')).toBe(broken);
});

test('a file that breaks a rule can be corrected, and keeps its comments', () => {
  writeFileSync(fileOf('bad'), `${MINE.replace('tries: 3', 'tires: 3')}`);
  save('bad', readTeam(home, 'mine'));
  expect(readTeam(home, 'bad')).toEqual(readTeam(home, 'mine'));
  expect(read('bad')).toContain('# The work itself');
});

test('a value that is used in several places is never changed in all of them', () => {
  const shared = 'name: Shared\nsteps:\n  - { id: do, name: &n Do, who: main, hands_over: x }\n  - { id: you, name: *n, who: you, hands_over: y, if_fails: do }\n';
  writeFileSync(fileOf('shared'), shared);
  const team = readTeam(home, 'shared');
  expect(() => save('shared', { ...team, steps: [{ ...team.steps[0]!, name: 'Work' }, team.steps[1]] })).toThrow(FileMistake);
  expect(read('shared')).toBe(shared);
});

test('no half or left-over file stays behind', () => {
  change('mine', (team) => void (team.name = 'Ours'));
  save('docs', READY_MADE.build, null);
  expect(() => save('docs', READY_MADE.build, null)).toThrow();
  expect(readdirSync(join(home, 'teams')).toSorted()).toEqual(['build.yaml', 'design.yaml', 'docs.yaml', 'mine.yaml', 'research.yaml']);
});

test('a ready-made team can be brought back, also when its file is broken or gone', () => {
  const fresh = read('build');
  change('build', (team) => void (team.name = 'Other'));
  const old = versionOf('build');
  writeFileSync(fileOf('build'), 'name: Bad: worse\n');
  expect(() => resetTeam(home, 'build', old)).toThrow(FileChanged);
  resetTeam(home, 'build', versionOf('build'));
  expect(read('build')).toBe(fresh);
  removeTeam(home, 'mine');
  expect(existsSync(fileOf('mine'))).toBe(false);
  expect(() => resetTeam(home, 'mine', null)).toThrow('not a ready-made team');
  expect(() => resetTeam(home, 'constructor', null)).toThrow('not a ready-made team');
});

test('a ready-made team can not be removed, and removing twice is fine', () => {
  expect(() => removeTeam(home, 'build')).toThrow('ready-made');
  expect(existsSync(fileOf('build'))).toBe(true);
  removeTeam(home, 'mine');
  removeTeam(home, 'mine');
});

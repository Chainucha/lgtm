import { expect, test } from 'vitest';
import type { ProjectFile, Settings } from '../../server/settings.ts';
import { onTopOf, projectText, readProjectText, readSettingsText, sameText, settingsText, without, wrongIn } from './forms.ts';

const settings: Settings = { agents_at_once: 2, models: ['haiku', 'opus'], open_tasks_per_project: 3, silent_minutes: 7.5, compact_at: 250_000, token_limit: 15_000_000, wiki: 'C:/wiki', lessons_after: 4, tailscale: true, team: 'build', merge: 'lgtm', pull_request: { then: 'you', how: 'merge' }, env_files: 'leave' };
const project: ProjectFile = {
  name: 'shop', folder: 'C:/code/shop', team: 'build', merge: 'hand', env_files: 'leave',
  checks: [{ name: 'Types', run: 'npx tsc', minutes: 10 }, { name: 'Browser', run: 'npm run e2e', minutes: 0.5, once: true }],
  site: { run: 'npm run dev -- --port {port}', address: 'http://localhost:3000' },
  scripts: [{ name: 'seed', run: 'npm run seed', for: 'made-up data' }],
  risky: [{ name: 'Database', files: ['db/**', 'src/{a,b}.ts'], lines: 'ALTER TABLE', database: true }],
};

test('what a form shows and gives back is what the file says', () => {
  expect(readSettingsText(settingsText(settings))).toEqual({ value: settings, problems: [] });
  expect(readProjectText(projectText(project))).toEqual({ value: project, problems: [] });
});

test('an empty optional field is left out of the file', () => {
  expect(readSettingsText({ ...settingsText(settings), wiki: ' ', lessons_after: '', compact_at: '', token_limit: { on: false, millions: '' } }).value).toEqual({ agents_at_once: 2, models: ['haiku', 'opus'], open_tasks_per_project: 3, silent_minutes: 7.5, tailscale: true, team: 'build', merge: 'lgtm', pull_request: { then: 'you', how: 'merge' }, env_files: 'leave' });
  const text = projectText(project);
  const { value } = readProjectText({ ...text, site: { ...text.site, on: false }, scripts: [], risky: [{ ...text.risky[0]!, lines: '' }], checks: [] });
  expect(value).toEqual({ name: 'shop', folder: 'C:/code/shop', team: 'build', merge: 'hand', env_files: 'leave', checks: [], risky: [{ name: 'Database', files: ['db/**', 'src/{a,b}.ts'], database: true }] });
});

test('the size for compacting is in thousands on the page and in tokens in the file', () => {
  const read = (compact_at: string) => readSettingsText({ ...settingsText(settings), compact_at });
  expect(settingsText(settings).compact_at).toBe('250');
  expect(read('100').value.compact_at).toBe(100_000);
  expect(settingsText({ ...settings, compact_at: 150_500 }).compact_at).toBe('150.5');
  expect(read('150.5').value.compact_at).toBe(150_500);
  expect(read('262.144').value.compact_at).toBe(262_144);
  for (const wrong of ['much', '0', '99.9', '200000']) expect(read(wrong).problems).toEqual([{ path: ['compact_at'], message: 'use a number from 100 to 1000. It counts in thousands of tokens' }]);
});

test('the limit of tokens is off, or a number in millions on the page and in tokens in the file', () => {
  const read = (on: boolean, millions: string) => readSettingsText({ ...settingsText(settings), token_limit: { on, millions } });
  expect(settingsText(settings).token_limit).toEqual({ on: true, millions: '15' });
  const { token_limit: _, ...none } = settings;
  expect(settingsText(none).token_limit).toEqual({ on: false, millions: '' });
  expect(read(false, '').value).not.toHaveProperty('token_limit');
  expect([read(true, '0.1'), read(true, '2.5'), read(true, '1000')].map(({ value }) => value.token_limit)).toEqual([100_000, 2_500_000, 1_000_000_000]);
  // An empty field is a mistake, and never means that there is no limit.
  for (const wrong of ['', 'much', '0', '-1', '15000000']) expect(read(true, wrong).problems, wrong).toEqual([{ path: ['token_limit'], message: 'use a number from 0.1 to 1000. It counts in million tokens' }]);
});

test('a project says only what it has of its own, and an empty field means General', () => {
  const bare: ProjectFile = { name: 'shop', folder: 'C:/code/shop', checks: [] };
  const text = projectText(bare);
  expect(text).toMatchObject({ merge: '', team: '', env_files: '', open_tasks_per_project: '', silent_minutes: '' });
  expect(readProjectText(text)).toEqual({ value: bare, problems: [] });
  expect(readProjectText({ ...text, merge: 'hand', silent_minutes: '30' }).value).toEqual({ ...bare, merge: 'hand', silent_minutes: 30 });
  expect(readProjectText({ ...text, open_tasks_per_project: '0' }).problems.map(({ path }) => path)).toEqual([['open_tasks_per_project']]);
});

test('the quotes that Windows puts around a copied path are not part of it', () => {
  expect(readSettingsText({ ...settingsText(settings), wiki: ' "C:\\my notes\\wiki" ' }).value.wiki).toBe('C:\\my notes\\wiki');
});

test('files of a risky change stand on lines of their own, and empty lines count for nothing', () => {
  const text = projectText({ ...project, risky: [{ name: 'Database', files: ['db/**'], database: false }] });
  expect(readProjectText({ ...text, risky: [{ ...text.risky[0]!, files: ' db/** \n\n src/proxy.ts\n' }] }).value.risky![0]!.files).toEqual(['db/**', 'src/proxy.ts']);
});

test.each(['', '0', '-1', 'two', '1.5', 'Infinity'])('"%s" is not a number of agents', (agents_at_once) => {
  expect(readSettingsText({ ...settingsText(settings), agents_at_once }).problems.map(({ path }) => path)).toEqual([['agents_at_once']]);
});

test('minutes can have a part, and must be above 0', () => {
  const minutes = (text: string) => readProjectText({ ...projectText(project), checks: [{ name: 'Types', run: 'npx tsc', minutes: text, once: false }] }).problems.map(({ path }) => path);
  expect(minutes('0.5')).toEqual([]);
  expect(minutes('0')).toEqual([['checks', 0, 'minutes']]);
  expect(minutes('')).toEqual([['checks', 0, 'minutes']]);
});

test('text that is typed back to what it was is no change', () => {
  const text = projectText(project);
  expect(sameText({ ...text, name: 'shop' }, text)).toBe(true);
  expect(sameText({ ...text, name: 'shop 2' }, text)).toBe(false);
  expect(sameText({ ...text, checks: text.checks.toReversed() }, text)).toBe(false);
});

test('a site that is off is no change, whatever its fields say', () => {
  const { site: _, ...noSite } = project;
  const text = projectText(noSite);
  expect(sameText({ ...text, site: { on: false, run: 'npm start', address: '' } }, text)).toBe(true);
  expect(sameText({ ...text, site: { on: true, run: '', address: '' } }, text)).toBe(false);
});

test('a file that changed meanwhile keeps its news, and your changes stay on top', () => {
  const from = projectText(project);
  const newest = projectText({ ...project, team: 'design', merge: 'lgtm', name: 'theirs' });
  expect(onTopOf(newest, { ...from, name: 'yours', env_files: 'copy' }, from)).toEqual({ ...newest, name: 'yours', env_files: 'copy' });
});

test('a rule or a check that somebody else added, changed or removed meanwhile is not undone by your changes in the same list', () => {
  const [types, browser] = [{ name: 'Types', run: 'npx tsc', minutes: 10 }, { name: 'Browser', run: 'npm run e2e', minutes: 5 }];
  const rule = { name: 'Database', files: ['db/**'], database: true };
  const from = projectText({ ...project, checks: [types, browser], risky: [rule] });
  const newest = projectText({ ...project, checks: [{ ...types, minutes: 20 }, { name: 'Lint', run: 'npm run lint', minutes: 1 }], risky: [rule, { ...rule, name: 'Sign in' }] });
  const mine = { name: 'Links', run: 'npm run links', minutes: '3', once: false };
  const both = onTopOf(newest, { ...from, checks: [{ ...from.checks[0]!, run: 'npm run types' }, from.checks[1]!, mine], risky: [{ ...from.risky[0]!, lines: 'ALTER' }] }, from);
  expect(both.checks.map(({ name, run, minutes }) => `${name}: ${run}, ${minutes}`)).toEqual(['Types: npm run types, 20', 'Links: npm run links, 3', 'Lint: npm run lint, 1']);
  expect(both.risky.map(({ name, lines }) => `${name} ${lines}`)).toEqual(['Database ALTER', 'Sign in ']);
});

test('what you removed or gave another name does not come back, unless somebody else changed it meanwhile', () => {
  const from = projectText(project);
  const newest = projectText({ ...project, checks: [project.checks[0]!, { ...project.checks[1]!, minutes: 2 }], scripts: [...project.scripts!, { name: 'new', run: 'n', for: 'x' }] });
  const both = onTopOf(newest, { ...from, checks: [{ ...from.checks[0]!, name: 'Typecheck' }], scripts: [] }, from);
  expect(both.checks.map(({ name, minutes }) => `${name} ${minutes}`)).toEqual(['Typecheck 10', 'Browser 2']);
  expect(both.scripts.map(({ name }) => name)).toEqual(['new']);
});

test('a problem stands at the field that its path names', () => {
  const text = projectText(project);
  const problems = [{ path: ['checks', 1, 'run'], message: 'must not be empty' }, { path: ['site', 'address'], message: 'is no address' }, { path: ['name'], message: 'must not be empty' }];
  expect(wrongIn(problems, text, project)).toEqual({ 'checks.1.run': 'Must not be empty.', 'site.address': 'Is no address.', name: 'Must not be empty.' });
});

test('a problem with one file of a risky change names the file', () => {
  const sent = { ...project, risky: [{ name: 'Database', files: ['db/**', '/src'], database: false }] };
  expect(wrongIn([{ path: ['risky', 0, 'files', 1], message: 'write it from the top' }], projectText(sent), sent)).toEqual({ 'risky.0.files': '"/src": write it from the top.' });
});

test('a problem without a field of its own stands at its list, or at no field', () => {
  const problems = [{ path: ['scripts'], message: 'two of them have the same name' }, { path: ['checks', 0], message: 'is odd' }, { path: ['colour'], message: 'is unknown' }, { path: [], message: 'is empty' }];
  expect(wrongIn(problems, projectText(project), project)).toEqual({ scripts: 'Two of them have the same name.', checks: 'Is odd.', '': 'Is unknown. Is empty.' });
});

test('a change takes away what was said about that field and its list, and nothing else', () => {
  const wrong = { name: 'a', scripts: 'b', 'scripts.0.name': 'c', 'scripts.0.run': 'd', 'scripts.10.name': 'e', '': 'f' };
  expect(without(wrong, 'scripts.0.name')).toEqual({ name: 'a', 'scripts.0.run': 'd', 'scripts.10.name': 'e' });
  expect(without(wrong, 'scripts')).toEqual({ name: 'a' });
});

test('a project can choose one thing about a pull request itself and follow General for the other', () => {
  const text = projectText(project);
  expect(text.pull_request).toEqual({ then: '', how: '' });
  expect(readProjectText(text).value).not.toHaveProperty('pull_request');
  const value = readProjectText({ ...text, merge: 'pull-request', pull_request: { then: 'checks', how: '' } }).value;
  expect(value).toMatchObject({ merge: 'pull-request', pull_request: { then: 'checks' } });
  expect(projectText(value).pull_request).toEqual({ then: 'checks', how: '' });
});

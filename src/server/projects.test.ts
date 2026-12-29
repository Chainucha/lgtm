import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { defaultSettings, readSettings } from '../store/files.ts';
import { createProjects } from './projects.ts';

test('a mistake in one project file stops only that project', async () => {
  const home = mkdtempSync(join(tmpdir(), 'lgtm-projects-'));
  const site = join(home, 'site');
  mkdirSync(join(home, 'projects'));
  mkdirSync(site);
  execFileSync('git', ['init', '-q', site]);
  writeFileSync(join(home, 'projects', 'good.yaml'), 'name: Good\nfolder: C:/good\nteam: build\n');
  writeFileSync(join(home, 'projects', 'site.yaml'), `name: Site\nfolder: ${JSON.stringify(site)}\nteam: build\nchekcs: []\n`);
  const projects = createProjects(home, () => [], defaultSettings);
  expect(Object.keys(projects.all())).toEqual(['good']);
  expect(projects.get('good').name).toBe('Good');
  expect(() => projects.get('site')).toThrow('site.yaml');
  expect(() => projects.get('gone')).toThrow('There is no project "gone" any more');
  // Without this, a second project would be added for the same folder.
  await expect(projects.find(site)).rejects.toThrow('site.yaml');
  expect(readdirSync(join(home, 'projects'))).toHaveLength(2);
});

test('a new project follows General until it has a value of its own, and its own value comes first', async () => {
  const home = mkdtempSync(join(tmpdir(), 'lgtm-projects-'));
  const shop = join(home, 'shop');
  mkdirSync(shop);
  execFileSync('git', ['init', '-q', shop]);
  const general = (text: string) => writeFileSync(join(home, 'settings.yaml'), text);
  general('merge: hand\nteam: design\n');
  const projects = createProjects(home, () => [], () => readSettings(home));
  expect(await projects.find(shop)).toMatchObject({ id: 'shop', isNew: true, project: { merge: 'hand', team: 'design', env_files: 'leave', open_tasks_per_project: 3 } });
  const file = join(home, 'projects', 'shop.yaml');
  expect(readFileSync(file, 'utf8')).not.toMatch(/^(team|merge|env_files|open_tasks|silent)/m);

  general('merge: lgtm\nteam: design\nopen_tasks_per_project: 5\n');
  expect(projects.get('shop')).toMatchObject({ merge: 'lgtm', team: 'design', open_tasks_per_project: 5 });
  writeFileSync(file, `${readFileSync(file, 'utf8')}merge: hand\nopen_tasks_per_project: 1\n`);
  expect(projects.get('shop')).toMatchObject({ merge: 'hand', team: 'design', open_tasks_per_project: 1 });
});

test('the silent minutes of a project count for it alone, and a project that is gone or broken follows General', () => {
  const home = mkdtempSync(join(tmpdir(), 'lgtm-projects-'));
  mkdirSync(join(home, 'projects'));
  const file = join(home, 'projects', 'shop.yaml');
  const projects = createProjects(home, () => [], () => ({ ...defaultSettings(), silent_minutes: 20 }));
  writeFileSync(file, 'name: Shop\nfolder: C:/shop\nsilent_minutes: 45\n');
  expect(projects.silentMinutes('shop')).toBe(45);
  expect(projects.silentMinutes('other')).toBe(20);
  writeFileSync(file, 'name: Shop\nfolder: C:/shop\nsilent_minutes: often\n');
  expect(projects.silentMinutes('shop')).toBe(20);
  rmSync(file);
  expect(projects.silentMinutes('shop')).toBe(20);
});

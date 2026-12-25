import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { createProjects } from './projects.ts';

test('a mistake in one project file stops only that project', async () => {
  const home = mkdtempSync(join(tmpdir(), 'lgtm-projects-'));
  const site = join(home, 'site');
  mkdirSync(join(home, 'projects'));
  mkdirSync(site);
  execFileSync('git', ['init', '-q', site]);
  writeFileSync(join(home, 'projects', 'good.yaml'), 'name: Good\nfolder: C:/good\nteam: build\n');
  writeFileSync(join(home, 'projects', 'site.yaml'), `name: Site\nfolder: ${JSON.stringify(site)}\nteam: build\nchekcs: []\n`);
  const projects = createProjects(home, () => []);
  expect(Object.keys(projects.all())).toEqual(['good']);
  expect(projects.get('good').name).toBe('Good');
  expect(() => projects.get('site')).toThrow('site.yaml');
  expect(() => projects.get('gone')).toThrow('There is no project "gone" any more');
  // Without this, a second project would be added for the same folder.
  await expect(projects.find(site)).rejects.toThrow('site.yaml');
  expect(readdirSync(join(home, 'projects'))).toHaveLength(2);
});

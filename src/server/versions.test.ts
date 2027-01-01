import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { versionsIn } from './versions.ts';

test('the versions of the packages that a failure names, as installed or else as the project asks for them', () => {
  const folder = mkdtempSync(join(tmpdir(), 'lgtm-versions-'));
  writeFileSync(join(folder, 'package.json'), JSON.stringify({ dependencies: { react: '^19.0.0', '@hono/node-server': '^2.0.0', zod: '4.x' }, devDependencies: { vite: '^8.0.0' } }));
  for (const [name, version] of [['react', '19.3.1'], ['@hono/node-server', '2.2.0']] as const) {
    mkdirSync(join(folder, 'node_modules', name), { recursive: true });
    writeFileSync(join(folder, 'node_modules', name, 'package.json'), JSON.stringify({ version }));
  }
  const windows = String.raw`at C:\shop\node_modules\@hono\node-server\dist\index.js`;
  expect(versionsIn(folder, `zod: invalid input\n${windows}\nin react-dom, which knows my-react`)).toEqual(['@hono/node-server 2.2.0', 'zod, 4.x in package.json']);
  expect(versionsIn(folder, 'react is not defined')).toEqual(['react 19.3.1']);
});

test('a project without a readable package.json has no versions', () => {
  const folder = mkdtempSync(join(tmpdir(), 'lgtm-versions-'));
  expect(versionsIn(folder, 'zod')).toEqual([]);
  writeFileSync(join(folder, 'package.json'), '{ broken');
  expect(versionsIn(folder, 'zod')).toEqual([]);
});

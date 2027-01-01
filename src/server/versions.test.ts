import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { publicPackages } from './versions.ts';

const npm = (name: string, version: string) => ({ version, resolved: `https://registry.npmjs.org/${name}/-/${name.split('/').at(-1)}-${version}.tgz` });
function project(packages: Record<string, object>, { name = 'shop', asks = {} }: { name?: string; asks?: Record<string, string> } = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'lgtm-versions-'));
  const names = Object.keys(packages).filter((one) => !one.includes('/node_modules/'));
  writeFileSync(join(folder, 'package.json'), JSON.stringify({ name, dependencies: { ...Object.fromEntries(names.map((one) => [one, '*'])), ...asks } }));
  writeFileSync(join(folder, 'package-lock.json'), JSON.stringify({ packages: { '': { name }, ...Object.fromEntries(Object.entries(packages).map(([one, locked]) => [`node_modules/${one}`, locked])) } }));
  return publicPackages(folder);
}

test('the versions of the packages that a failure names, by the lock file', () => {
  const { named } = project({ react: npm('react', '19.3.1'), '@hono/node-server': npm('@hono/node-server', '2.2.0'), zod: npm('zod', '4.6.7-beta.1') });
  expect(named('zod: invalid input\nat node_modules/@hono/node-server/dist/index.js\nin react-dom, which knows my-react')).toEqual(['@hono/node-server 2.2.0', 'zod 4.6.7-beta.1']);
  expect(named('react is not defined')).toEqual(['react 19.3.1']);
});

test('a package that the project does not ask for itself is named only by its folder', () => {
  const folder = mkdtempSync(join(tmpdir(), 'lgtm-versions-'));
  writeFileSync(join(folder, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/once': npm('once', '1.4.0') } }));
  const { named } = publicPackages(folder);
  expect(named('it ran once')).toEqual([]);
  expect(named('at node_modules/once/once.js:3:1')).toEqual(['once 1.4.0']);
});

test.each<[string, object, Record<string, string>?]>([
  ['comes from Git with a secret', { version: '1.0.0', resolved: 'git+https://u:TOKEN@example.test/x.git#abc' }, { x: 'git+https://u:TOKEN@example.test/x.git' }],
  ['comes from a file', { version: 'file:../x', resolved: 'file:../x' }],
  ['is a folder of the project', { resolved: 'packages/x', link: true }],
  ['comes from another registry', { version: '1.0.0', resolved: 'https://npm.example.test/x/-/x-1.0.0.tgz' }],
  ['only looks like the public registry', { version: '1.0.0', resolved: 'https://registry.npmjs.org.example.test/x/-/x-1.0.0.tgz' }],
  ['has the name of another one', { name: 'y', ...npm('y', '1.0.0') }],
  ['has no address', { version: '1.0.0' }],
  ['has no plain version', { ...npm('x', '1.0.0'), version: '1.0.0 of Example' }],
])('a package that %s is left out', (_name, locked, asks) => {
  const packages = project({ x: locked, zod: npm('zod', '4.6.7') }, asks && { asks });
  expect(packages.named('x and zod')).toEqual(['zod 4.6.7']);
  expect([packages.isPublic('x'), packages.isPublic('zod')]).toEqual([false, true]);
});

test('a name that one of two places takes from elsewhere is left out', () => {
  expect(project({ x: npm('x', '1.0.0'), 'zod/node_modules/x': { version: '2.0.0', resolved: 'file:../x' } }).isPublic('x')).toBe(false);
});

test('scoped packages are left out when the lock file names another registry, and always those of the scope of the project', () => {
  const scoped = { '@example/ui': npm('@example/ui', '1.0.0'), '@types/node': npm('@types/node', '26.0.0'), zod: npm('zod', '4.6.7') };
  const said = '@example/ui, @types/node, zod';
  expect(project(scoped).named(said)).toEqual(['@example/ui 1.0.0', '@types/node 26.0.0', 'zod 4.6.7']);
  expect(project(scoped, { name: '@example/shop' }).named(said)).toEqual(['@types/node 26.0.0', 'zod 4.6.7']);
  expect(project({ ...scoped, '@example/api': { version: '1.0.0', resolved: 'https://npm.example.test/@example/api/-/api-1.0.0.tgz' } }).named(said)).toEqual(['zod 4.6.7']);
});

test('a project without a readable lock file has no versions', () => {
  const folder = mkdtempSync(join(tmpdir(), 'lgtm-versions-'));
  expect(publicPackages(folder).named('zod')).toEqual([]);
  writeFileSync(join(folder, 'package.json'), JSON.stringify({ dependencies: { zod: 'git+https://u:TOKEN@example.test/zod.git' } }));
  expect(publicPackages(folder).named('zod')).toEqual([]);
  for (const broken of ['{ broken', 'null', '{"packages":null}']) {
    writeFileSync(join(folder, 'package-lock.json'), broken);
    expect(publicPackages(folder).isPublic('zod')).toBe(false);
  }
});

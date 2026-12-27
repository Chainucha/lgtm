import { expect, test } from 'vitest';
import { readPatch } from './changes.ts';
import { findRisky, type RiskyRule } from './risky.ts';
import type { Part } from './task.ts';

const change = (path: string, ...lines: string[]) => readPatch(`diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1,2 +1,2 @@\n${lines.join('\n')}\n`);
const database: RiskyRule = { name: 'Database', files: ['src/store/!(*.test).ts'], lines: 'create table|alter table', database: true };
const part = (changesDatabase: boolean): Part => ({ id: 'p1', name: 'Table', risk: 'high', changesDatabase });
const found = (rule: Partial<RiskyRule>, changes: ReturnType<typeof change>, parts: Part[] = []) => findRisky([{ ...database, ...rule }], changes, parts).map(({ files }) => files.map(({ path }) => path).join(' ')).join();

test('a rule needs the file, and a changed line when it names lines', () => {
  expect(found({}, change('src/store/looks.ts', "+  'ALTER TABLE looks ADD COLUMN again'"))).toBe('src/store/looks.ts');
  expect(found({}, change('src/store/looks.ts', '-CREATE TABLE looks'))).toBe('src/store/looks.ts');
  expect(found({}, change('src/store/looks.ts', ' ALTER TABLE looks', '+const a = 1;'))).toBe('');
  expect(found({}, change('src/store/looks.test.ts', '+ALTER TABLE looks'))).toBe('');
  expect(found({}, change('src/web/looks.ts', '+ALTER TABLE looks'))).toBe('');
});

test('without lines every change of the file counts, also one that Git shows no lines for', () => {
  const binary = readPatch('diff --git a/db/data.sqlite b/db/data.sqlite\nindex 1..2 100644\nBinary files a/db/data.sqlite and b/db/data.sqlite differ\n');
  expect(found({ files: ['db/**'], lines: undefined }, binary)).toBe('db/data.sqlite');
  // A task can hide the lines of any file this way, so a rule that asks for lines counts it too.
  expect(found({ files: ['db/**'] }, binary)).toBe('db/data.sqlite');
  expect(found({}, binary)).toBe('');
});

test('the name of the file is not one of its lines', () => {
  expect(found({ files: ['**'], lines: 'token' }, change('src/token.ts', '+const a = 1;'))).toBe('');
});

test('one rule asks once for all its files, and a planned database part is enough for a database rule', () => {
  const both = [...change('src/store/a.ts', '+CREATE TABLE a'), ...change('src/store/b.ts', '+CREATE TABLE b')];
  expect(found({}, both)).toBe('src/store/a.ts src/store/b.ts');
  expect(found({}, both, [part(false)])).toBe('src/store/a.ts src/store/b.ts');
  expect(found({}, both, [part(true)])).toBe('');
  expect(found({ database: false }, both, [part(true)])).toBe('src/store/a.ts src/store/b.ts');
});

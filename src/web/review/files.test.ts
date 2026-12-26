import { expect, test } from 'vitest';
import { byWorth, openAtFirst } from './files.ts';

const file = (path: string, added = 1) => ({ path, added, removed: 0, patch: '' });

test('code comes first, then its tests, then what a tool wrote', () => {
  const files = ['package-lock.json', 'src/a.test.ts', 'src/latest.ts', 'dist/app.js', 'tests/b.ts', 'src/build.ts'].map((path) => file(path));
  expect(byWorth(files).map(({ path }) => path)).toEqual(['src/latest.ts', 'src/build.ts', 'src/a.test.ts', 'tests/b.ts', 'package-lock.json', 'dist/app.js']);
});

test('files stand open until together they are too much, and a small one still fits after a large one', () => {
  expect([...openAtFirst([file('a.ts', 300), file('b.ts', 200), file('c.ts', 50), file('yarn.lock', 1)], 400)]).toEqual(['a.ts', 'c.ts']);
});

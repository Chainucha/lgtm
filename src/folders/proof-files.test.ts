import { existsSync, mkdirSync, mkdtempSync, readdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { beforeEach, expect, test } from 'vitest';
import { createProofFiles, type ProofFiles } from './proof-files.ts';

let home: string;
let files: ProofFiles;
/** Something of yours that lies outside. */
let outside: string;

const at = (...path: string[]) => join(home, 'proof', ...path);
function put(path: string, text = '12345'): string {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
  return path;
}
const link = (target: string, path: string) => symlinkSync(target, path, 'junction');

beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), 'lgtm-proof-files-'));
  outside = mkdtempSync(join(tmpdir(), 'lgtm-outside-'));
  files = createProofFiles(home);
  for (const name of ['mine.png', '1/now-1-phone.png', '1/notes.txt']) put(join(outside, name));
});
const isWhole = () => readdirSync(outside, { recursive: true }).length === 4;

test('only the pictures of that task go, and its logs and every other task stay', () => {
  for (const name of ['3/1/now-1-phone.png', '3/1/before-1-desktop-2x.png', '3/2/last-now-1-phone.png', '3/1/1-tests.log', '4/1/now-1-phone.png', '33/1/now-1-phone.png']) put(at(name));
  expect(files.of(3)).toEqual({ pictures: { files: 3, bytes: 15 }, other: { files: 1, bytes: 5 } });
  expect(files.all()).toEqual({ pictures: { files: 5, bytes: 25 }, other: { files: 1, bytes: 5 } });
  expect(files.deletePictures(3)).toBe(true);
  expect(readdirSync(at('3', '1'))).toEqual(['1-tests.log']);
  expect([files.of(4).pictures.files, files.of(33).pictures.files]).toEqual([1, 1]);
  // Once more changes nothing, and neither does a task without a folder.
  expect([files.deletePictures(3), files.deletePictures(99), files.of(99)]).toEqual([true, true, { pictures: { files: 0, bytes: 0 }, other: { files: 0, bytes: 0 } }]);
});

test('a name that lgtm does not give, or in another place, is no picture to delete', () => {
  const others = ['3/mine.png', '3/1/My photo.png', '3/1/..png', '3/1/now.png.bak', '3/1/deep/now.png', '3/mine/now.png'].map((name) => put(at(name)));
  expect(files.of(3)).toMatchObject({ pictures: { files: 0 }, other: { files: 6 } });
  expect(files.deletePictures(3)).toBe(true);
  expect(others.every(existsSync)).toBe(true);
});

test('a task is a number, so no name leads out of the folder', () => {
  put(at('3/1/now-1-phone.png'));
  for (const wrong of ['..', '../..', '3/../../..', '', 0, -1, 1.5, NaN, Infinity, 1e300]) {
    for (const work of [files.of, files.deletePictures, files.deleteAll]) expect(() => work(wrong as number), String(wrong)).toThrow('is not the number of a task');
    expect(files.problem(wrong as number)).toContain('is not the number of a task');
  }
  expect([existsSync(at('3/1/now-1-phone.png')), isWhole()]).toEqual([true, true]);
});

test('nothing goes through a junction, wherever it stands', () => {
  put(at('3/1/now-1-phone.png'));
  put(at('3/1/1-tests.log'));
  // In the folder of a run, in place of a run, and in place of the folder of a task.
  link(outside, at('3', '1', 'deep'));
  link(join(outside, '1'), at('3', '2'));
  link(outside, at('4'));
  expect(files.of(3)).toMatchObject({ pictures: { files: 1 }, other: { files: 1 } });
  expect(files.all()).toMatchObject({ pictures: { files: 1 }, other: { files: 1 } });
  expect(files.problem(3)).toContain('is a link to another place');
  expect(files.problem(4)).toContain('is a link to');
  expect(files.deleteAll(3)).toBe(false);
  expect(readdirSync(at('3', '1')).sort()).toEqual(['1-tests.log', 'deep', 'now-1-phone.png']);
  for (const work of [files.of, files.deletePictures, files.deleteAll]) expect(() => work(4)).toThrow('lgtm deletes nothing through a link');
  expect(files.deletePictures(3)).toBe(true);
  expect([readdirSync(at('3', '1')).sort(), readdirSync(at('3', '2')).sort()]).toEqual([['1-tests.log', 'deep'], ['notes.txt', 'now-1-phone.png']]);
  expect(isWhole()).toBe(true);
});

test('when the whole proof folder is a link to another place, nothing there is deleted', () => {
  const elsewhere = mkdtempSync(join(tmpdir(), 'lgtm-elsewhere-'));
  const picture = put(join(elsewhere, '3', '1', 'now-1-phone.png'));
  link(elsewhere, at());
  expect(files.problem(3)).toContain('is a link to');
  expect(() => files.deleteAll(3)).toThrow('lgtm deletes nothing through a link');
  expect(existsSync(picture)).toBe(true);
});

test('the whole folder of one task goes, and only that one', () => {
  for (const name of ['3/1/now-1-phone.png', '3/1/1-tests.log', '3/2/1-tests.log', '4/1/1-tests.log']) put(at(name));
  expect(files.problem(3)).toBeNull();
  expect([files.deleteAll(3), files.deleteAll(3)]).toEqual([true, true]);
  expect(readdirSync(at())).toEqual(['4']);
  expect(isWhole()).toBe(true);
});

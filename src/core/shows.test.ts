import { expect, test } from 'vitest';
import { isWorkersFile, readShows } from './shows.ts';

const decisions = [{ id: 'd1', text: 'small letters' }, { id: 'd2', text: 'large letters' }];
const says = { changed: true, text: 'The menu is beside the name' };
const read = (...lines: string[]) => readShows(lines, decisions);

test('reads each kind of pointer', () => {
  const lines = [
    ' 1 | Test | list > keeps | order ',
    '1 | page | /rankings?look=a | The menu is beside the name',
    '1 | step | 1: before your yes | shots/a.png | The menu is beside the name',
    '2 | design | A: calm | /a | The menu is beside the name',
    '2 | design | B: loud | /b | The menu is beside the name',
  ];
  expect(read(...lines)).toEqual({
    problems: [],
    shows: [
      { decision: 'd1', kind: 'test', what: 'list > keeps | order' },
      { decision: 'd1', kind: 'page', what: '/rankings?look=a', says },
      { decision: 'd1', kind: 'step', name: '1: before your yes', what: 'shots/a.png', says },
      { decision: 'd2', kind: 'design', name: 'A: calm', what: '/a', says },
      { decision: 'd2', kind: 'design', name: 'B: loud', what: '/b', says },
    ],
  });
});

test('a sentence can say that nothing changed, and can hold a line of its own', () => {
  expect(read('1 | page | / | Nothing changed, only the code is shorter | faster').shows[0]!.says).toEqual({ changed: false, text: 'Nothing changed, only the code is shorter | faster' });
});

test.each(['Nothing changed except the button, which is green', 'Nothing has changed on this page apart from the title', 'Nothing changed, but the prices are larger'])('a sentence that names an exception is a change: %s', (text) => {
  expect(read(`1 | page | / | ${text}`).shows[0]!.says).toEqual({ changed: true, text });
});

test('a page stands there once for each decision', () => {
  const { shows, problems } = read('1 | page | / | New title', '1 | page | / | New button', '2 | page | / | New footer');
  expect(problems).toEqual([expect.stringContaining('The page / stands there twice')]);
  expect(shows.map(({ says }) => says!.text)).toEqual(['New title', 'New footer']);
});

test.each(['1 | page | /', '1 | page | / | ', '1 | step | 1: start | a.png'])('a picture needs a sentence, but can still be used: %s', (line) => {
  const { shows, problems } = read(line);
  expect(problems).toEqual([expect.stringContaining('does not say what changed')]);
  expect(shows).toHaveLength(1);
  expect(shows[0]).not.toHaveProperty('says');
});

test.each(['/rankings?look=a', 'design/a.html', 'http://localhost:3000/en', 'http://task-2.localhost:4600/', 'shots/a.png'])('a step can be at %s', (where) => {
  expect(read(`1 | step | 1: calm | ${where} | It is calm`)).toMatchObject({ problems: [], shows: [{ what: where }] });
});

test.each(['https://example.com/a', 'http://example.com/', 'http://localhost.evil.com/', 'C:/secret.html', 'file:///c:/a.html', '//evil.com', 'notes.txt'])('a step cannot be at %s', (where) => {
  expect(read(`1 | step | 1: calm | ${where} | It is calm`)).toMatchObject({ shows: [], problems: [expect.stringContaining("can't be read")] });
});

test.each(['3 | test | x', '0 | test | x', '1 | guess | x', '1 | test |', '1 | page | https://example.com | New', '1 | page | //example.com | New', 'x'])('cannot read %s', (line) => {
  expect(read(line)).toMatchObject({ shows: [], problems: [expect.stringContaining('from 1 to 2')] });
});

test('one design is no choice', () => {
  expect(read('1 | design | A: calm | /a | Calm', '2 | design | A: loud | /b | Loud').problems).toEqual([expect.stringContaining('the only design'), expect.stringContaining('the only design')]);
});

test.each(['Before', 'B: After', '2. after the change', 'old', 'Old look', 'Now (dark)', 'After: calm'])('a design named "%s" is a time and not a version', (name) => {
  expect(read(`1 | design | ${name} | a.png | Calm`, '1 | design | C: loud | b.png | Loud').problems).toEqual([expect.stringContaining('not a version to choose')]);
});

test('a version may only begin like one of those words', () => {
  expect(read('1 | design | A: Oldstyle numbers | a.png | Calm', '1 | design | Nowhere | b.png | Loud', '1 | design | C: After dark | c.png | Dark', '1 | design | Old paper | d.png | Warm', '1 | design | Now playing | e.png | Big').problems).toEqual([]);
});

test('a file comes from the worker, a page does not', () => {
  const kind = 'step' as const;
  expect(['shots/a.png', '/a', 'http://localhost:3000/'].map((what) => isWorkersFile({ kind, what }))).toEqual([true, false, false]);
});

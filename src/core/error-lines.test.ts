import { expect, test } from 'vitest';
import { errorLinesOf, isLessError, isSameError, plainMessage } from './error-lines.ts';

test.each([
  ['numbers and durations', 'src/a.ts(12,3): error TS2322 after 1.25 s', 'src/a.ts(14,9): error TS2322 after 980 ms'],
  ['ports and times', '2026-12-31T10:00:01Z http://localhost:4310 refused', '2027-01-01T23:59:59Z http://localhost:4320 refused'],
  ['temporary folders', String.raw`open C:\Users\me\AppData\Local\Temp\lgtm-aB3x\out.txt failed`, String.raw`open C:\Users\me\AppData\Local\Temp\lgtm-Zz9q\out.txt failed`],
  ['temporary folders on other systems', 'open /tmp/x-1a/out failed', 'open /var/folders/zz/T/x-9/out failed'],
  ['ids and colours', '\u001B[31mcommit 1a2b3c4d5e\u001B[39m broke', 'commit 9f8e7d6c5b broke'],
  ['names of logs', 'in: C:/npm-cache/_logs/2026-12-31T10_00_01_123Z-debug-0.log', 'in: C:/npm-cache/_logs/2027-01-01T23_59_59_004Z-debug-0.log'],
])('two messages are the same without their %s', (_name, one, other) => {
  expect(plainMessage(one)).toBe(plainMessage(other));
});

test('two messages with other words or another error code stay different', () => {
  expect(plainMessage('error TS2322 in a.ts')).not.toBe(plainMessage('error TS2345 in a.ts'));
  expect(plainMessage('list is empty')).not.toBe(plainMessage('link is empty'));
});

const error = (file: number, line = 3) => `src/f${'x'.repeat(file)}.ts(${line},1): error TS2322: Type 'string' is not assignable to type 'number'.`;
/** The output of a type check with errors in this many files. */
const types = (files: number, line = 3) => ['> tsc', ...Array.from({ length: files }, (_, i) => error(i + 1, line)), '', `Found ${files} ${files === 1 ? 'error in one file' : `errors in ${files} files`}.`].join('\n');

test('fewer errors and none of a new kind is less, also when the last one is left, and the end of the output is the same', () => {
  for (const [before, now] of [[36, 26], [26, 7], [7, 1]] as const) {
    expect(isLessError(errorLinesOf(types(before)), errorLinesOf(types(now)))).toBe(true);
    expect(isSameError(errorLinesOf(types(before)), errorLinesOf(types(now)))).toBe(false);
  }
  const other = errorLinesOf(types(7).replace('TS2322', 'TS2345'));
  expect(isLessError(errorLinesOf(types(26)), other)).toBe(false);
  expect(isSameError(errorLinesOf(types(7)), other)).toBe(false);
});

test('the same errors are the same in another order, at other lines, and with other calls, passed tests and totals around them', () => {
  const noise = '✓ shows an error for an empty list\n    at fail (src/a.ts:3:1)\n';
  const [one, other] = [`${error(1)}\n${error(2)}\n✖ 2 problems (2 errors, 1 warning)`, `${noise}${error(2, 90)}\n${error(1, 8)}\n✖ 2 problems (2 errors, 0 warnings)`];
  expect(isSameError(errorLinesOf(one), errorLinesOf(other))).toBe(true);
  // One message in two places is not one in three.
  expect(isLessError(errorLinesOf(`${error(1)}\n${error(1, 9)}\n${error(1, 12)}`), errorLinesOf(`${error(1)}\n${error(1, 9)}`))).toBe(true);
});

/** What ESLint writes for errors on this many lines of one file. */
const lint = (count: number) => ['C:/shop/src/a.ts', ...Array.from({ length: count }, (_, i) => `  ${i + 1}:5  error  'x${'y'.repeat(i % 30)}' is never used  no-unused-vars`), '', `✖ ${count} problems (${count} errors, 0 warnings)`, '  3 errors and 0 warnings potentially fixable with the \`--fix\` option.'].join('\n');

test('the lines of ESLint begin with their place, and still each of them counts', () => {
  expect(errorLinesOf(lint(160)).count).toBe(160);
  expect(isLessError(errorLinesOf(lint(160)), errorLinesOf(lint(120)))).toBe(true);
  expect(isSameError(errorLinesOf(lint(120)), errorLinesOf(lint(80)))).toBe(false);
});

test('lines that only count are left out, and one error has the same words as many', () => {
  expect(errorLinesOf(`${error(1)}\n Test Files  1 failed | 4 passed (5)\n      Tests  3 failed | 20 passed (23)\n3 failing\nFound 1 error in src/a.ts:3`).count).toBe(1);
  expect(isLessError(errorLinesOf(`${error(1)}\n${error(2)}\ncould not compile due to 2 previous errors`), errorLinesOf(`${error(1)}\ncould not compile due to 1 previous error`))).toBe(true);
});

test('a coverage that rises is not the same failure', () => {
  const coverage = (percent: string) => errorLinesOf(`ERROR: Coverage for lines (${percent}) does not meet the threshold (90%), 12 files`);
  expect(isSameError(coverage('61%'), coverage('75.5%'))).toBe(false);
  expect(isSameError(coverage('61.25 %'), coverage('61.25 %'))).toBe(true);
  expect(plainMessage('12 of 30 files, 88.5% in 3 s')).toBe('<n> of <n> files, 88.5% in <n>');
});

test('without a line that names an error the warnings count, and then the end', () => {
  const unformatted = (...files: string[]) => `Checking formatting...\n${files.map((file) => `[warn] ${file}\n`).join('')}`;
  expect(isLessError(errorLinesOf(unformatted('a.ts', 'b.ts')), errorLinesOf(unformatted('b.ts')))).toBe(true);
  expect(isSameError(errorLinesOf('it stopped after 3 s'), errorLinesOf('it stopped after 4 s'))).toBe(true);
  expect(isSameError(errorLinesOf('it stopped'), errorLinesOf('it hangs'))).toBe(false);
});

test('a very long output stays small, and still says when there are fewer errors', () => {
  const many = (count: number) => errorLinesOf(types(count));
  expect(JSON.stringify(many(900)).length).toBeLessThan(2_500);
  expect(isLessError(many(900), many(800))).toBe(true);
  expect(isSameError(many(900), many(900))).toBe(true);
});

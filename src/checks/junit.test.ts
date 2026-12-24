import { expect, test } from 'vitest';
import { findTests, readJunit } from './junit.ts';

const XML = `<testsuites><testsuite name="a">
<testcase classname="tests/list.test.ts" name="list &gt; keeps the &quot;new&quot; filter" time="0.1"/>
<testcase classname="x" name="list &gt; sorts by A &amp; B" time="0.1"><failure message="no">at x</failure></testcase>
<testcase name="later"><skipped/></testcase>
<testcase name="plain title" time="0.1">
</testcase></testsuite></testsuites>`;

test('reads passed, failed and skipped tests', () => {
  expect(readJunit(XML)).toEqual([
    { name: 'list > keeps the "new" filter', result: 'passed' },
    { name: 'list > sorts by A & B', result: 'failed' },
    { name: 'later', result: 'skipped' },
    { name: 'plain title', result: 'passed' },
  ]);
});

test.each([
  ['keeps the "new" filter', 1],
  ['list > keeps the "new" filter', 1],
  ['LIST keeps  the "new" filter', 1],
  ['filter', 0],
  ['list', 0],
  ['', 0],
])('finds %s only by a whole title', (wanted, count) => {
  expect(findTests(readJunit(XML), wanted)).toHaveLength(count);
});

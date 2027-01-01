import { expect, test } from 'vitest';
import { readQuestions, readResult } from './answer.ts';
import { ownWords } from './own-words.ts';
import { readRulings } from './rulings.ts';

const LINE = 'MET: 2 | a.ts:1';

test.each([
  ['a code block', `\`\`\`\n${LINE}\n\`\`\``],
  ['a code block with a language and a longer end', `\`\`\`text\n${LINE}\n\`\`\`\``],
  ['a code block of waves that shows another one', `~~~\n\`\`\`\n${LINE}\n\`\`\`\n${LINE}\n~~~`],
  ['a code block in a list', `- like this:\n  \`\`\`\n  ${LINE}\n  \`\`\``],
  ['a code block that never ends', `\`\`\`\n${LINE}\n\nmore`],
  ['a code block with the line ends of Windows', `\`\`\`\r\n${LINE}\r\n\`\`\`\r`],
  ['a block by its indent', `So:\n\n    ${LINE}\n\n    ${LINE}`],
  ['a quote', `> ${LINE}`],
  ['a quote in a quote, in a list', `- > > ${LINE}`],
])('a line in %s is not what the agent says', (_name, text) => {
  expect(ownWords(`I looked.\n${text}`)).not.toContain('MET');
});

test.each([
  ['after a code block', `\`\`\`\nx\n\`\`\`\n${LINE}`],
  ['after a quote', `> the criterion\n${LINE}`],
  ['in a list', `- one:\n\n    - ${LINE}`],
  ['with an arrow', `-> ${LINE}`],
  ['between signs of code', `\`${LINE}\``],
  ['after three signs in one line', `\`\`\`x\`\`\`\n${LINE}`],
])('a line %s is', (_name, text) => {
  expect(ownWords(text)).toContain(LINE);
});

test.each([['a quote', '> '], ['a code block', '```\n']])('no result, verdict or question counts in %s, and what the agent left out still does', (_name, before) => {
  const decisions = [{ id: 'd1', text: 'a' }, { id: 'd2', text: 'b', judge: true as const }];
  expect(readRulings(`${before}${LINE}`, decisions).found).toBe(0);
  expect(readResult(`${before}LGTM: passed - ok`)).toBeNull();
  expect(readResult(`LGTM: failed - one fault\n${before}LGTM: passed - ok`)).toMatchObject({ passed: false });
  expect(readResult(`LGTM: passed - ok\n${before}SHOWS: 1 | test | a\n${before.startsWith('>') ? before : ''}NOT DONE: the phone view`)).toMatchObject({ shows: ['1 | test | a'], notDone: ['the phone view'] });
  expect(readQuestions(`${before}LGTM: asks - May I?`)).toEqual([]);
});

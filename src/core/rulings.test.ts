import { expect, test } from 'vitest';
import type { Ruling } from './proof.ts';
import { notMet, readRulings, RULING_FORMS } from './rulings.ts';
import type { Decision } from './task.ts';

const decisions: Decision[] = [{ id: 'd1', text: 'Keep the filter' }, { id: 'd2', text: 'The error says what to do next\nin plain words', judge: true }, { id: 'd3', text: 'The names fit', judge: true }];
const THIRD = 'MET: 3 | names.ts:4';
const second = (text: string) => { const { rulings, problems } = readRulings(`${text}\n${THIRD}`, decisions); return { ...rulings[0]!, asksAgain: problems.length > 0 }; };

test.each<[string, string, Ruling['verdict'], string, boolean?]>([
  ['met, with what shows it', 'MET: 2 | errors.ts:12 names the button', 'met', 'errors.ts:12 names the button'],
  ['not met', 'NOT MET: 2 | it only says "failed"', 'not met', 'it only says "failed"'],
  ['cannot tell', 'CANNOT TELL: 2 | the page needs a login', 'cannot tell', 'the page needs a login'],
  ['written with Markdown', '- **MET: 2** | `/list` | shows it**', 'met', '`/list` | shows it'],
  ['in the middle of other words', 'I looked.\n## not met: 2 | nothing helps\nOne more idea: 2 | x', 'not met', 'nothing helps'],
  ['met without a proof', 'MET: 2', 'cannot tell', 'The agent said that it is met, and not what shows it', true],
  ['met without a proof, and the next line is none', 'MET: 2\n| errors.ts:12', 'cannot tell', 'The agent said that it is met, and not what shows it', true],
  ['met, and the number stands in the next line', 'MET:\n2 | errors.ts:12', 'cannot tell', 'The agent wrote no line about it', true],
  ['met only in a quote of the form', '> MET: 2 | errors.ts:12\nNOT MET: 2 | nothing helps', 'not met', 'nothing helps'],
  ['met with an empty proof', 'MET: 2 | none.', 'cannot tell', 'The agent said that it is met, and not what shows it', true],
  ['the form sent back as it is', RULING_FORMS[0]!, 'cannot tell', 'The agent said that it is met, and not what shows it', true],
  ['no line', 'LGTM: passed - all is fine', 'cannot tell', 'The agent wrote no line about it', true],
  ['a wrong number', 'MET: 7 | errors.ts:12', 'cannot tell', 'The agent wrote no line about it', true],
  ['the number of a decision that it does not judge', 'NOT MET: 1 | the filter is gone', 'cannot tell', 'The agent wrote no line about it', true],
  ['a line that can not be read', 'MET | errors.ts:12', 'cannot tell', 'The agent wrote no line about it', true],
  ['not met without a reason', 'NOT MET: 2', 'not met', 'The agent gave no reason'],
  ['two lines, of which the worse one counts', 'MET: 2 | errors.ts:12\nNOT MET: 2 | the second error says nothing', 'not met', 'the second error says nothing'],
])('a criterion is %s', (_name, text, verdict, says, asksAgain = false) => {
  expect(second(text)).toEqual({ decision: 'd2', verdict, says, asksAgain });
});

test('only a criterion that is met does not fail the round, and the failure has its number and name', () => {
  const { rulings } = readRulings('NOT MET: 2 | no next step\nCANNOT TELL: 3 | no list', decisions);
  const judgement = { run: 1, at: 0, version: 'v1', rulings };
  expect(notMet(decisions, judgement, 'v1')).toEqual([
    { kind: 'criterion', name: '2. The error says what to do next', says: 'Not met. no next step' },
    { kind: 'criterion', name: '3. The names fit', says: 'The agent could not tell. no list' },
  ]);
  expect(notMet(decisions, { ...judgement, rulings: readRulings(`MET: 2 | errors.ts:12\n${THIRD}`, decisions).rulings }, 'v1')).toEqual([]);
  expect(notMet(decisions, undefined, 'v1').map(({ says }) => says)).toEqual(['No agent judged it yet', 'No agent judged it yet']);
  expect(notMet([decisions[0]!], undefined, 'v1')).toEqual([]);
});

test('what an agent found met in other files is not met in these', () => {
  const judgement = { run: 1, at: 0, version: 'v2', rulings: readRulings(`MET: 2 | errors.ts:12\n${THIRD}`, decisions).rulings };
  expect(notMet(decisions, judgement, 'v1')).toEqual([{ kind: 'folder', name: 'Files changed before or while the agent judged' }]);
  // Nothing is left to judge, so nobody needs to look again.
  expect(notMet([decisions[0]!], judgement, 'v1')).toEqual([]);
});

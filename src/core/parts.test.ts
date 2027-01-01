import { expect, test } from 'vitest';
import { readResult } from './answer.ts';
import { riskOfPlan } from './models.ts';
import { databaseParts, helpersOf, readMark } from './parts.ts';
import { READY_MADE } from './ready-made.ts';
import { apply, createTask } from './task.ts';

const partsIn = (text: string) => readResult(`${text}\nLGTM: passed - ok`)!.parts;

test('a planner can say which decisions a part is for', () => {
  expect(partsIn('**PART: high, database, for 1 3 | Saved filters**\n- PART: low, for 2, 2 | Button\nPART: medium | Rest')).toEqual([
    { id: 'p1', name: 'Saved filters', risk: 'high', changesDatabase: true, decisions: ['d1', 'd3'] },
    { id: 'p2', name: 'Button', risk: 'low', changesDatabase: false, decisions: ['d2'] },
    { id: 'p3', name: 'Rest', risk: 'medium', changesDatabase: false },
  ]);
});

test.each([
  ['high, for 1, 2, and 3', ['d1', 'd2', 'd3'], false],
  ['high, for d1 and d3', ['d1', 'd3'], false],
  ['high, for 1, database', ['d1'], true],
  ['high, for 1-3', undefined, false],
  ['high, for all', undefined, false],
  ['high risk, database, for none', undefined, true],
])('a high-risk part written as "%s" is never lost', (start, decisions, changesDatabase) => {
  expect(partsIn(`PART: ${start} | Payment\nPART: low | Button`)).toEqual([
    { id: 'p1', name: 'Payment', risk: 'high', changesDatabase, ...(decisions && { decisions }) },
    { id: 'p2', name: 'Button', risk: 'low', changesDatabase: false },
  ]);
});

test.each([
  ['- **PART:** high, database | Pay', true], ['PART: **high**, database | Pay', true], ['PART 2: high | Pay', false], ['**PART 2:** `high`, _database_ | **Pay**', true], ['PART: _high_ | Pay', false],
  ['1. PART: high | Pay', false], ['**PART 2**: **high, database** | Pay', true], ['PART: high (database) | Pay', true],
])('a part written as "%s" is read', (line, changesDatabase) => {
  expect(readResult(`${line}\nPART: low | Button\nLGTM: passed - ok`)).toMatchObject({ unread: [], unclear: [], parts: [{ id: 'p1', name: 'Pay', risk: 'high', changesDatabase }, { id: 'p2', name: 'Button', risk: 'low', changesDatabase: false }] });
});

test.each([
  'PART: hgih, database | Pay', 'PART: high, database: Pay', 'PART: database | Pay', 'PART high | Pay', '- [ ] PART: urgent | Pay', 'PART: low |', 'Part 2: risky | Pay', 'And PART: high | Pay',
])('a line such as "%s" is no part, and lgtm knows that it could not read it', (line) => {
  expect(readResult(`${line}\nPART: low | Button\nLGTM: passed - ok`)).toMatchObject({ unread: [line], parts: [{ id: 'p1', name: 'Button' }] });
});

test('a sentence about parts is no line that lgtm could not read', () => {
  const text = 'Part 2: the table comes first\nThis part: a | b\nParts: two\nPARTS: 2\nThe PART lines come last.\n| part | risk |';
  expect(readResult(`${text}\nLGTM: passed - ok`)).toMatchObject({ parts: [], unread: [], unclear: [] });
});

test('a line whose numbers lgtm leaves out is named, and one that has none is not', () => {
  const lines = ['PART: high, for 1, two with opus | Payment', 'PART: low, after all | Button', 'PART: high risk | Table', 'PART: low, for 1 3 | Rest'];
  expect(readResult(`${lines.join('\n')}\nLGTM: passed - ok`)).toMatchObject({ unread: [], unclear: lines.slice(0, 2) });
});

test.each([
  'high, opus, for 1 3', 'high, for 1 3, opus', 'high, for 1 3, model: opus', 'high, for 1 3 with claude-opus-5-6', 'high (opus), for 1 and 3', 'high, model=`Opus`, for 1 3',
  'high, for 1 3, opus 4.6', 'high, best-one, for 1 3', 'high, opus 5, for 1 3', 'high, for 1, 3, Claude Opus', 'high, claude opus 5.6, for 1 3', 'high, for 1 3, opus-5', 'high, claude 5, for 1 3', 'high, fable, for 1 3',
  'high, for 1 3 on opus model', 'high, for 1 3, on opus model', 'high, by opus, for 1 3', 'high, for 1 3 by opus', 'high, model: gpt-6, for 1 3', 'high, for 1 3 with model: gpt-6', 'high, for 1 3 (model: opus)',
  'high, for 1, opus-5, 3', 'high, opus[1m], for 1 3', 'high, run it on opus only, for 1 3', 'high, opus with high effort, for 1 3',
])('a model in "%s" does not cost the part its decisions', (start) => {
  const { parts } = readResult(`PART: ${start} | Payment\nLGTM: passed - ok`, ['best-one', 'opus'])!;
  expect(parts).toEqual([{ id: 'p1', name: 'Payment', risk: 'high', changesDatabase: false, decisions: ['d1', 'd3'] }]);
});

test.each([
  'high, for 1 two, opus', 'high, for 1, two, opus 5', 'high, for all opus', 'high, for 1-3, opus', 'high, opus 1 3', 'high, opus 4 5 6, for 1', 'high, for 1 opus 5 3', 'high, for 1, gpt-6', 'high, for 1, opusplan', 'high, data model, for 1', 'high, model: for 1',
  // Beside a model these could be decisions too, and a list that lacks one hides it before your yes.
  'high, for 1, two with opus', 'high, for 1, opus 3', 'high, for 1 3, opus 5', 'high, for 1, opus 4-5', 'high, 2 helpers on opus, for 1 3', 'high, for 1 3, step 5 on opus', 'high, for 1 3, run it on opus', 'high, for 1 and the rest with opus',
])('a model does not make "%s" clear, so the part names no decisions', (start) => {
  expect(partsIn(`PART: ${start} | Payment`)).toEqual([{ id: 'p1', name: 'Payment', risk: 'high', changesDatabase: false }]);
});

test('a model does not hide the database or the order either', () => {
  expect(partsIn('PART: low | Table\nPART: high, opus, database, for 1, after 1 haiku | Payment')[1]).toEqual({ id: 'p2', name: 'Payment', risk: 'high', changesDatabase: true, decisions: ['d1'], after: ['p1'] });
  expect(partsIn('PART: low | Table\nPART: high, database with opus 5, after 1 on haiku 4.5, for 2 | Payment')[1]).toEqual({ id: 'p2', name: 'Payment', risk: 'high', changesDatabase: true, decisions: ['d2'], after: ['p1'] });
});

test('a number that no decision has is dropped, so a part never points at nothing', () => {
  const task = createTask(1, {
    project: 'shop', title: 'Filter', decisions: [{ id: 'd1', text: 'in the link' }], parts: [], chat: { id: 'mine', pid: 7 },
    loop: READY_MADE.build!, place: { kind: 'normal', folder: 'C:/shop' },
  }, 0);
  const { parts } = apply(task, { kind: 'parts-set', parts: partsIn('PART: high, for 1 7 | Link\nPART: low, for 9 | Button') }, 0);
  expect(parts[0]!.decisions).toEqual(['d1']);
  expect(parts[1]).not.toHaveProperty('decisions');
});

const saved = (text: string) => {
  const task = createTask(1, { project: 'shop', title: 'Filter', decisions: [{ id: 'd1', text: 'in the link' }], parts: [], chat: { id: 'mine', pid: 7 }, loop: READY_MADE.build!, place: { kind: 'normal', folder: 'C:/shop' } }, 0);
  return apply(task, { kind: 'parts-set', parts: partsIn(text) }, 0).parts;
};

test('a planner can say which parts must be ready before another one starts', () => {
  const parts = saved('PART: low | Table\nPART: low, for 1, after 1 | Button\nPART: high, after part 1 and 2, for 1, database | Saved filters');
  expect(parts.map(({ after }) => after)).toEqual([undefined, ['p1'], ['p1', 'p2']]);
  expect(parts[2]).toMatchObject({ decisions: ['d1'], changesDatabase: true });
});

test.each([
  ['after the table'],
  ['after 1-2'],
  ['after all'],
])('a part with an unclear order, such as "%s", stays in the list and waits for nothing', (order) => {
  const last = saved(`PART: low | Table\nPART: low | Button\nPART: high, for 1, ${order} | Payment`)[2]!;
  expect(last).toEqual({ id: 'p3', name: 'Payment', risk: 'high', changesDatabase: false, decisions: ['d1'] });
});

test('a part waits only for earlier parts, never for itself, a later one, or one that does not exist', () => {
  const parts = saved('PART: low, after 1 2 | Table\nPART: low, after 0 1 3 9 | Button\nPART: low | Rest');
  expect(parts.map(({ after }) => after)).toEqual([undefined, ['p1'], undefined]);
});

const helper = (id: string, description: string) => ({ id, ...readMark(description) });
const PARTS = ['p1', 'p2', 'p3'].map((id) => ({ id, name: id, risk: 'low' as const, changesDatabase: false }));
/** The helpers on each part of a task, and those on the task as a whole. */
const namesOn = (id: number, ...chats: Parameters<typeof helpersOf<ReturnType<typeof helper>>>[1]) => {
  const { parts, whole } = helpersOf({ id, parts: PARTS }, chats);
  return { ...Object.fromEntries(Object.entries(parts).map(([part, helpers]) => [part, helpers.map((one) => one.id)])), whole: whole.map((one) => one.id) };
};

test('a helper whose description starts with "lgtm 10/2,3:" stands on parts 2 and 3 of task 10, without that mark in its text', () => {
  expect(readMark('lgtm 10/2,3: Write the form')).toEqual({ mark: { task: 10, parts: [2, 3] }, about: 'Write the form' });
  expect(readMark('LGTM 10/2, 3 : Write the form')).toEqual({ mark: { task: 10, parts: [2, 3] }, about: 'Write the form' });
  expect(namesOn(10, { task: 10, helpers: [helper('coder', 'lgtm 10/2,3: Write the form')] })).toEqual({ p1: [], p2: ['coder'], p3: ['coder'], whole: [] });
});

test.each(['Write the form', 'Look at lgtm 10/2: the form', 'lgtm 10: the form', 'lgtm 10/x: the form'])('a helper without a mark, such as "%s", stands on the whole task and keeps its text', (description) => {
  expect(readMark(description)).toEqual({ about: description });
  expect(namesOn(10, { task: 10, helpers: [helper('coder', description)] })).toEqual({ p1: [], p2: [], p3: [], whole: ['coder'] });
});

test('a helper marked with a part that does not exist stands on the whole task, never on another part', () => {
  const helpers = [helper('lost', 'lgtm 10/9: x'), helper('zero', 'lgtm 10/0: x'), helper('half', 'lgtm 10/2,9: x')];
  expect(namesOn(10, { task: 10, helpers })).toEqual({ p1: [], p2: ['half'], p3: [], whole: ['lost', 'zero'] });
});

test('when one chat works on two tasks, each helper stands on the task it is marked with', () => {
  const chats = [
    { task: 9, helpers: [helper('for 9', 'lgtm 9/1: x'), helper('for 10', 'lgtm 10/1: x'), helper('no mark', 'x')] },
    { task: null, helpers: [helper('other chat', 'x')] },
  ];
  expect(namesOn(9, ...chats)).toEqual({ p1: ['for 9'], p2: [], p3: [], whole: ['no mark'] });
  expect(namesOn(10, ...chats)).toEqual({ p1: ['for 10'], p2: [], p3: [], whole: [] });
});

test.each([
  ['medium-high', 'high'], ['medium to high', 'high'], ['low/medium', 'medium'], ['low, high for the data', 'high'], ['medium, highlights the row', 'medium'], ['high, was medium', 'high'],
])('of the risks in "%s" the highest one counts', (risk, expected) => {
  expect(partsIn(`PART: ${risk} | Pay`)).toMatchObject([{ name: 'Pay', risk: expected }]);
});

const planOf = (text: string) => readResult(`${text}\nLGTM: passed - ok`)!;

test.each([
  'PART: low | high | Pay', 'PART: low | database | Migrate users', 'PART: low, db migration | Move users', 'PART: low, touches money | Pay', 'PART: low, urgent | Pay', 'PART: medium, for payments | Pay',
  'Part 2 (backend): high, database | Pay', '**Part B:** high, database | Pay', 'PART_2: high, database | Pay', '| Pay | high | database |', '2. Pay | high', 'PART: Pay with a card', 'PART: high, database: Pay', 'PART: hgih | Pay', 'Part 2: risky | Pay',
  'PART 2: High risk - Pay', 'PART 2 (High, Database): Move the users', 'PART 2: risky - Pay', '| MODEL column | high | database |', 'LGTM-7 | Pay | high, database', '| Pay | low/high |', '| Pay | High-risk |', 'PART: low | Migrate users (high risk)', 'PART: low | Migrate users [High-risk, database]', 'PART: low | **Migrate users - high risk**', 'PART: low | High risk: Migrate users', 'PART: low | high risk', '| Migrate | database.users |', '| Migrate | database.sql |',
])('lgtm does not call a plan safe that has the line "%s"', (line) => {
  expect(riskOfPlan(planOf(`PART: low | Button\n${line}`))).not.toBeNull();
});

test.each([
  'PART: medium risk, for 1 3, after 1 | Button', 'PART: low, for all | Button', 'PART: low, for 1-3 | Button', 'PART: low, opus, for d1 and d3 | Button', '**PART 2: low** | `*.ts` files', 'PART: low | Show high scores first',
  'PART lines:', 'PART 1: Add the button', 'Part 1: `find(): User | null`', 'Part 2: the table comes first', 'The risk is low, and the database stays.', 'MODEL: review | opus (high risk)', '| part | risk |',
  'PART: low, for 1 | Show high-risk parts in red', 'PART: low | Explain what high risk means', 'PART: low | Sort by high risk first', 'PART: low | High-risk parts in red', '| src/database.ts | add a column |', '| database.test.tsx | a case |', '| Button | low |', '| `font-medium` | the label |', '**MODEL:** review | opus, high risk',
])('a safe plan stays safe with the line "%s"', (line) => {
  expect(riskOfPlan(planOf(`PART: low | Button\n${line}`))).toBeNull();
});

test('a risk that stands behind the first line counts for the part too', () => {
  expect(partsIn('PART: low | high, database | Pay')).toEqual([{ id: 'p1', name: 'high, database | Pay', risk: 'high', changesDatabase: true }]);
  expect(partsIn('PART: low | *.ts files\nPART: low | *Button*\nPART: low | **Show high | low**')).toMatchObject([{ name: '*.ts files', risk: 'low' }, { name: 'Button', risk: 'low' }, { name: 'Show high | low', risk: 'high' }]);
});

test.each(['high, 1, two with opus', 'high, 1, opus 3'])('a list without the word "for" is unclear beside a model as well: "%s"', (start) => {
  expect(planOf(`PART: ${start} | Pay`)).toMatchObject({ parts: [{ id: 'p1', name: 'Pay', risk: 'high' }], unclear: [`PART: ${start} | Pay`] });
  expect(partsIn(`PART: ${start} | Pay`)[0]).not.toHaveProperty('decisions');
});

test('a very long line does not hold lgtm up', () => {
  const start = performance.now();
  for (const line of ['part ' + ': risk '.repeat(5_000), 'PART ' + 'PART '.repeat(5_000) + '| x', '| ' + 'high '.repeat(5_000), 'PART: low' + ' and'.repeat(5_000), `PART: low ${'('.repeat(5_000)} | x`, `PART: low ${'"'.repeat(5_000)} | x`]) planOf(line);
  expect(performance.now() - start).toBeLessThan(2_000);
});

test.each([
  ['PART 1: low: edit database.ts', 0],
  ['PART 1: low: move src/database/open.ts', 0],
  ['PART 1: low: change the database.', 1],
  ['PART 2: the database, and database.ts', 1],
])('a PART line that lgtm can not read: "%s" names the database %i times', (line, count) => {
  expect(databaseParts({ parts: [], unread: [line] })).toHaveLength(count);
});

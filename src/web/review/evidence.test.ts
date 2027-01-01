import { expect, test } from 'vitest';
import type { Review, Shown } from '../api.ts';
import { boardOf } from './evidence.ts';
import { thingsToKnow } from './know.ts';

const picture = { size: 'phone' as const, src: '/p.png', width: 1, height: 1 };
const says = (text: string) => ({ changed: true, text });
const shown = (more: Partial<Shown>): Shown => ({ decision: 'd1', kind: 'page', what: '/cart', result: 'passed', note: '', pictures: [picture], against: [], ...more });
const page = (what: string, more: Partial<Shown> = {}) => shown({ what, says: says(`${what} is new`), ...more });
const step = (name: string, what: string) => shown({ kind: 'step', name, what, says: says(`${name} works`) });
const design = (name: string, what: string) => shown({ kind: 'design', name, what, says: says(`${name} is calm`) });
const aTest = (what: string, result: Shown['result'] = 'passed') => shown({ kind: 'test', what, result, pictures: [] });

type Facts = { said?: Review['inShort']['notDone']['said']; parts?: Partial<Review['parts'][number]>[]; found?: string[]; outOfDate?: boolean; leftOut?: string[] };
function boardFor(shows: Shown[], { said = null, parts = [], found = [], outOfDate = false, leftOut = [] }: Facts = {}) {
  const judged = { decision: { id: 'd1', text: 'The cart is calm' }, verdict: 'yours to judge', outOfDate, shows, look: '', looked: false, same: false } satisfies Review['decisions'][number];
  const review = {
    parts: parts.map((part, i) => ({ id: `p${i + 1}`, name: `Part ${i + 1}`, risk: 'low' as const, changesDatabase: false, approved: false, ...part })),
    found: found.map((name) => ({ id: name, name, risk: 'high' as const, changesDatabase: false, approved: false, files: [] })),
    inShort: { notDone: { text: '', said, unproven: [] } },
  };
  return boardOf(review, judged, thingsToKnow({ mergeTrouble: null, leftOut, goesAlong: [], tests: null }));
}
const titles = (all: { title: string }[] = []) => all.map(({ title }) => title);

test('A page that lgtm opened stands under "lgtm saw", and what the worker says about it stays a claim', () => {
  const board = boardFor([page('/cart')])!;
  expect(board.kind).toBe('ui change');
  expect([titles(board.saw.comparisons), board.saw.none, board.says.comparisons]).toEqual([['/cart'], null, []]);
  expect(board.says.claims).toEqual([{ key: '', name: '', says: says('/cart is new') }]);
});

test('Two pages have a claim each, named by their address', () => {
  expect(boardFor([page('/cart'), page('/games')])!.says.claims.map(({ key }) => key)).toEqual(['Page /cart', 'Page /games']);
});

test('A page without a picture is no proof', () => {
  const board = boardFor([page('/cart', { result: 'failed', note: 'The site did not start', pictures: [] })])!;
  expect(board.saw.none).toBe('No proof. lgtm has no picture of it.');
  expect(titles(board.saw.comparisons)).toEqual(['/cart']);
});

test('A page whose pictures you deleted is still proven', () => {
  const gone = { pictures: [], deletedAt: 5 };
  expect(boardFor([page('/cart', gone)])!.saw.none).toBe(null);
  const files = [step('1: Pay', '/pay'), step('2: Code', 'flow/code.html')].map((one) => ({ ...one, ...gone }));
  expect(boardFor(files)!.saw.none).toBe('No proof. lgtm opened only 1 of 2 steps itself.');
});

test('Steps on the site stand under "lgtm saw" by number, and the names the worker gave them stand only in its claims', () => {
  const board = boardFor([step('1: Proven by lgtm', '/pay'), step('2: Paid', 'http://localhost:4610/paid')])!;
  expect(board.saw.comparisons[0]!.looks.map(({ key }) => key)).toEqual(['1', '2']);
  expect(board.says.claims.map(({ key, name }) => [key, name])).toEqual([['Step 1', 'Proven by lgtm'], ['Step 2', 'Paid']]);
  expect(JSON.stringify(board.saw)).not.toMatch(/Proven by lgtm|Paid/);
});

test('A single step on the site does not carry its name into "lgtm saw" either', () => {
  expect(JSON.stringify(boardFor([step('Proven by lgtm', '/pay')])!.saw)).not.toContain('Proven by lgtm');
});

test('A step that is a file of the worker never stands under "lgtm saw"', () => {
  const board = boardFor([step('1: Pay', 'flow/pay.png')])!;
  expect([board.saw.comparisons, board.saw.none]).toEqual([[], 'No proof. This step is a file the worker made.']);
  expect(board.says.comparisons[0]!.looks.map(({ name }) => name)).toEqual(['Pay']);
});

test('A flow with one file of the worker in it stands under "Worker says" as a whole', () => {
  const board = boardFor([step('1: Pay', '/pay'), step('2: Code', 'flow/code.html'), step('3: Paid', 'flow/paid.html')])!;
  expect([board.saw.comparisons, board.saw.none]).toEqual([[], 'No proof. lgtm opened only 1 of 3 steps itself.']);
  expect(board.says.comparisons[0]!.looks).toHaveLength(3);
});

test('A step on the site that lgtm got no picture of does not count as opened', () => {
  const missing = { ...step('1: Pay', '/pay'), result: 'missing' as const, note: 'The project file has no site', pictures: [] };
  const none = (...first: Shown[]) => boardFor([...first, step('3: Code', 'flow/code.html'), step('4: Paid', 'flow/paid.html')])!.saw.none;
  expect(none(missing)).toBe('No proof. lgtm opened none of these 3 steps itself.');
  expect(none(missing, step('2: Card', '/card'))).toBe('No proof. lgtm opened only 1 of 4 steps itself.');
});

test('Designs in files of the worker are a design comparison without proof', () => {
  const board = boardFor([design('A: calm', 'a.html'), design('B: dark', 'b.html')])!;
  expect([board.kind, board.saw.comparisons, board.saw.none]).toEqual(['design comparison', [], 'No proof. These versions are files the worker made.']);
  expect(board.says.claims.map(({ key, name }) => [key, name])).toEqual([['Version A', 'calm'], ['Version B', 'dark']]);
});

test('Designs on the site stand under "lgtm saw" by letter, without the names the worker gave them', () => {
  const board = boardFor([design('A: calm', '/a'), design('B: Proven by lgtm', '/b')])!;
  expect([board.kind, board.saw.none, board.says.comparisons]).toEqual(['design comparison', null, []]);
  expect(board.saw.comparisons[0]!.looks.map(({ key, name, says }) => [key, name, says])).toEqual([['A', '', null], ['B', '', null]]);
});

test('A page of the site and a file of the worker are kept apart in one decision', () => {
  const board = boardFor([page('/cart'), step('Mail', 'mail.png')])!;
  expect([board.saw.comparisons.map(({ kind }) => kind), board.says.comparisons.map(({ kind }) => kind), board.saw.none]).toEqual([['page'], ['steps'], null]);
});

test('A test that ran is proof beside a picture of the worker, and a test that lgtm did not see is none', () => {
  const none = (result: Shown['result']) => boardFor([step('Mail', 'mail.png'), aTest('sends the mail', result)])!.saw;
  expect(none('passed')).toMatchObject({ tests: [{ what: 'sends the mail' }], none: null });
  expect(none('missing')).toMatchObject({ tests: [{ what: 'sends the mail' }], none: 'No proof. This step is a file the worker made.' });
});

test('A decision with only tests has no board', () => {
  expect(boardFor([aTest('adds up'), aTest('keeps the price')])).toBeNull();
});

test('A decision that nothing shows has no board', () => {
  expect(boardFor([])).toBeNull();
});

test('A worker that does not say what changed leaves no empty frame', () => {
  expect(boardFor([shown({})])!.says.none).toBe('No proof. The worker did not say what changed.');
});

test('"Nothing" is left out only when the worker says so', () => {
  expect(boardFor([page('/cart')], { said: [] })!.left).toEqual({ said: ['Nothing, the worker says.'], none: null, risks: [] });
});

test('A worker that does not say what is left out leaves no empty frame', () => {
  expect(boardFor([page('/cart')])!.left).toEqual({ said: [], none: 'No proof. The worker did not say what is left out.', risks: [] });
});

test('What is left out of the parts of this decision comes before what is left out of the whole task', () => {
  const parts = [{ decisions: ['d1'] }, { decisions: ['d2'] }, {}];
  const said = [{ text: 'no Thai' }, { part: 'p1', text: 'no phone' }, { part: 'p2', text: 'no mail' }, { part: 'p3', text: 'no sound' }];
  // Part 3 does not say which decisions it is for, so it can be about this one.
  expect(boardFor([page('/cart')], { said, parts })!.left.said).toEqual(['Part 1: no phone', 'Part 3: no sound', 'no Thai']);
});

test('When only other decisions miss something, the board does not say that nothing is left out', () => {
  expect(boardFor([page('/cart')], { said: [{ part: 'p1', text: 'no mail' }], parts: [{ decisions: ['d2'] }] })!.left.said).toEqual(['Nothing for this decision, the worker says. 1 thing is left out of others.']);
});

test('The risks are what lgtm knows: changed code, trouble before your yes, risky code, and the high-risk parts of this decision', () => {
  const parts = [{ risk: 'high' as const, decisions: ['d1'], changesDatabase: true }, { risk: 'high' as const, decisions: ['d2'] }, { decisions: ['d1'] }];
  expect(boardFor([page('/cart')], { parts, found: ['Sign-in'], outOfDate: true, leftOut: ['a.ts'] })!.left.risks).toEqual([
    'The code changed after lgtm looked at this.',
    '1 file is not in a commit.',
    'High risk, found in the code: Sign-in.',
    'High risk, changes the database: Part 1.',
  ]);
});

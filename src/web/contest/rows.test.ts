import { expect, test } from 'vitest';
import type { Judged } from '../review/Proof.tsx';
import { databaseIn, decisionRows, manifestLines, modelsOf, yesesLeft } from './rows.ts';

const judged = (id: string, text: string) => ({ decision: { id, text } }) as Judged;
const part = (id: string, risk: 'low' | 'high', more: { approved?: boolean; changesDatabase?: boolean } = {}) => ({ id, name: `Part ${id}`, risk, changesDatabase: false, approved: false, files: [], ...more });

test('a decision of several attempts is one row, whatever its number is there, and the others stay with their attempt', () => {
  const a = { decisions: [judged('d1', 'Newest first'), judged('d2', 'Only in A')] };
  const b = { decisions: [judged('d1', 'Newest first'), judged('d2', 'Nine at most')] };
  const c = { decisions: [judged('d1', 'Newest first'), judged('d3', 'Nine at most')] };
  const { shared, own } = decisionRows([a, b, c]);
  expect(shared.map(({ text, of }) => [text, of.map((one) => one?.decision.id ?? null)])).toEqual([['Newest first', ['d1', 'd1', 'd1']], ['Nine at most', [null, 'd2', 'd3']]]);
  expect(own.map((all) => all.map(({ decision }) => decision.text))).toEqual([['Only in A'], [], []]);
});

test('the lines added to a file that names dependencies show, and other files say nothing', () => {
  const patch = 'diff --git a/package.json b/package.json\n--- a/package.json\n+++ b/package.json\n@@ -1,2 +1,3 @@\n {\n-  "old": "1"\n+  "new": "2"\n+\n';
  const file = (path: string) => ({ path, added: 1, removed: 1, patch });
  expect(manifestLines([file('web/package.json'), file('src/package.json.ts'), file('requirements-dev.txt')])).toEqual([{ path: 'web/package.json', lines: ['"new": "2"'] }, { path: 'requirements-dev.txt', lines: ['"new": "2"'] }]);
});

test('a pick says yes to all that is open, and each risky one needs a look', () => {
  const review = { parts: [part('p1', 'low'), part('p2', 'high', { approved: true }), part('p3', 'high')], found: [part('f1', 'high', { changesDatabase: true })] } as unknown as Parameters<typeof yesesLeft>[0];
  const { all, risky } = yesesLeft(review);
  expect([all, risky.map(({ id }) => id)]).toEqual([['p1', 'p3', 'f1'], ['p3', 'f1']]);
  expect(databaseIn(review)).toEqual(['Part f1']);
});

test('the models are those that did work, and before that those it gets', () => {
  const models = [{ step: 'do', auto: { by: 'team', name: 'opus' }, yours: null, now: null }, { step: 'plan', auto: { by: 'default' }, yours: null, now: null }] as Parameters<typeof modelsOf>[0]['models'];
  expect(modelsOf({ tokens: null, models })).toEqual(['opus']);
  expect(modelsOf({ tokens: { rows: [{ model: 'haiku' }, { model: 'haiku' }] } as never, models })).toEqual(['haiku']);
});

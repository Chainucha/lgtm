import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import type { CheckResult } from '../core/proof.ts';
import { createFacts } from './facts.ts';

const check = (more: Partial<CheckResult>): CheckResult => ({ name: 'Invoices of Jane', command: 'npm test', ok: false, seconds: 1, log: '', end: '', ...more });
const copy = mkdtempSync(join(tmpdir(), 'lgtm-facts-'));
writeFileSync(join(copy, 'package.json'), JSON.stringify({ name: '@bigone/ledger', dependencies: { zod: '4' } }));
writeFileSync(join(copy, 'package-lock.json'), JSON.stringify({ packages: { 'node_modules/zod': { version: '4.6.7', resolved: 'https://registry.npmjs.org/zod/-/zod-4.6.7.tgz' } } }));
const factsOf = createFacts(() => ({ name: 'Acme Shop', folder: 'C:/work/webstore' }), () => ['jane']);
const facts = (...checks: CheckResult[]) => factsOf({ project: 'acme-1', place: { kind: 'copy', folder: copy } as never }, { checks });

test('the researcher gets the failed checks without any name of the user or the project, and the versions of public packages', () => {
  const said = facts(
    check({ end: `Error: No room for jane, acme-1, webstore, bigone or a ledger\n    at run (${copy}/node_modules/zod/index.js:1:1)`, tests: { passed: 0, failed: 1, names: ['pays the invoice'] } }),
    check({ end: "src/a.ts(1,1): error TS2304: Cannot find name 'iban'." }),
    check({ ok: true, end: 'TypeError: x is not iterable' }),
  );
  expect(said).toEqual({
    failure: `A test of the project failed.\nThe program says:\nError: No room for ..., ..., ..., ... or a ...\n  at node_modules/zod/index.js:1:1\n\nA check of the project failed.\ntypescript says:\nfile.ts(1,1): error TS2304: Cannot find name '...'.`,
    versions: ['zod 4.6.7'],
  });
});

test('without words of a public tool nothing is left to look up', () => {
  expect(facts(check({ end: 'AssertionError: expected 1 to be 2' }))).toEqual({ failure: '', versions: [] });
  expect(facts(check({ ok: true }))).toEqual({ failure: '', versions: [] });
});

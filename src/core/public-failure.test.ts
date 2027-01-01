import { expect, test } from 'vitest';
import { type Own, publicFailure } from './public-failure.ts';

const PUBLIC = ['zod', 'react-dom', 'vite', 'typescript', 'eslint-plugin-react-hooks', '@typescript-eslint/eslint-plugin', '@testing-library/dom', 'react'];
const own: Own = { names: ['jane', 'Jane Example', 'Acme Shop', 'acme-shop'], isPublic: (name) => PUBLIC.includes(name) };
const read = (output: string) => publicFailure(output, own);

const TSC = `src/customers/invoice.ts(2,22): error TS2834: Relative import paths need explicit file extensions in ECMAScript imports when '--moduleResolution' is 'node16' or 'nodenext'. Consider adding an extension to the import path.
src/customers/invoice.ts(3,19): error TS2307: Cannot find module '@acme/private' or its corresponding type declarations.
src/customers/invoice.ts(4,19): error TS2307: Cannot find module 'zod/v5' or its corresponding type declarations.
C:/Users/jane/Acme Shop/src/jane-bank.ts(6,33): error TS2322: Type '"Jane's card"' is not assignable to type 'number'.
src/customers/invoice.ts(7,55): error TS2339: Property 'parseNow' does not exist on type 'ZodObject<{ iban: ZodString; }, $strip>'.
src/customers/invoice.ts(10,6): error TS2345: Argument of type '(i: string) => void' is not assignable to parameter of type '(i: Invoice) => void'.
  Types of parameters 'i' and 'i' are incompatible.
    Type 'Invoice' is not assignable to type 'string'.`;

const TSC_PRETTY = `\u001B[96msrc/customers/invoice.ts\u001B[0m:\u001B[93m6\u001B[0m:\u001B[93m33\u001B[0m - \u001B[91merror\u001B[0m\u001B[90m TS2322: \u001B[0mType 'number' is not assignable to type 'string'.

\u001B[7m6\u001B[0m export const first: Invoice = { iban: 3, total: 'Jane Example' };
\u001B[7m \u001B[0m \u001B[91m                                ~~~~\u001B[0m

  \u001B[96msrc/customers/invoice.ts\u001B[0m:\u001B[93m4\u001B[0m:\u001B[93m18\u001B[0m - The expected type comes from property 'iban' which is declared here on type 'Invoice'
    \u001B[7m4\u001B[0m type Invoice = { iban: string; total: number };`;

const ESLINT = `
C:\\Users\\jane\\Acme Shop\\src\\customers\\invoice.ts
   3:10  error    'customerIban' is assigned a value but never used          no-unused-vars
   8:3   error    React Hook "usePay" is called conditionally                react-hooks/rules-of-hooks
   9:3   warning  Unexpected console statement                               no-console
  12:1   error    Ask Jane before you import the bank                        no-restricted-imports
  14:5   error    Unexpected any. Specify a different type                   @typescript-eslint/no-explicit-any
  15:5   error    Invoices of Jane need an iban                              acme/needs-iban

✖ 6 problems (5 errors, 1 warning)`;

const VITEST = `stdout | src/invoice.test.ts > Jane Example pays her invoice
customer Jane Example has TypeError trouble with her iban

 ❯ src/invoice.test.ts (4 tests | 4 failed) 12ms
   × Jane Example pays her invoice 5ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 4 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  src/invoice.test.ts > Jane Example pays her invoice
AssertionError: expected { name: 'Jane Example', iban: 'DE12' } to deeply equal { name: 'John', iban: 'DE12' }

- Expected
+ Received

  {
    "iban": "DE12",
-   "name": "John",
+   "name": "Jane Example",
  }

 ❯ src/invoice.test.ts:6:102
      4| import { renderToString } from 'react-dom/server';
      5| const customer: any = { name: 'Jane Example', iban: 'DE12' };
      6| test('Jane Example pays her invoice', () => { console.log('customer Ja…
       |                                                       ^

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/4]⎯

 FAIL  src/invoice.test.ts > asks the bank
TypeError: customer.askBank is not a function
 ❯ src/invoice.test.ts:8:40
      8| test('asks the bank', () => { customer.askBank(); });
       |                                        ^

 FAIL  src/invoice.test.ts > throws its own
Error: Jane Example has no iban
 ❯ src/invoice.test.ts:9:38

 FAIL  src/invoice.test.ts > json
SyntaxError: Unexpected token 'J', "Jane Example" is not valid JSON
 ❯ src/invoice.test.ts:12:27

 FAIL  src/invoice.test.ts > react
Error: Element type is invalid: expected a string (for built-in components) or a class/function (for composite components) but got: object.
 ❯ renderElement ../../../jane/Acme Shop/node_modules/react-dom/cjs/react-dom-server-legacy.node.development.js:6446:15
 ❯ src/invoice.test.ts:11:23`;

const CRASH = `node:fs:785
  return binding.open(
                 ^

Error: ENOENT: no such file or directory, open 'C:\\Users\\jane\\Acme Shop\\invoice.json'
    at Object.openSync (node:fs:785:18)
    at file:///C:/Users/jane/Acme%20Shop/crash.mjs:2:1 {
  code: 'ENOENT',
  path: 'C:\\\\Users\\\\jane\\\\Acme Shop\\\\invoice.json'
}

Node.js v26.15.1`;

const STACK = `ZodError: Too deep in customer jane
    at Object.payInvoice [as validateJane] (C:\\Users\\jane\\Acme Shop\\node_modules\\zod\\v4\\core\\parse.js:20:15)
    at new Promise (<anonymous>)
    at askBank (C:\\Users\\jane\\Acme Shop\\node_modules\\@acme\\private\\index.js:1:1)
    at payInvoice (C:\\Users\\jane\\Acme Shop\\src\\invoice.ts:3:1)`;

test.each([
  ['tsc', TSC, 'typescript says:\nerror TS2834\nerror TS2307\nerror TS2307 about zod\nerror TS2322\nerror TS2339\nerror TS2345'],
  ['tsc with colours and source', TSC_PRETTY, 'typescript says:\nerror TS2322'],
  ['ESLint', ESLINT, `These rules of eslint failed:
no-unused-vars
react-hooks/rules-of-hooks
no-restricted-imports
@typescript-eslint/no-explicit-any`],
  ['vitest', VITEST, `The program says:
TypeError: ... is not a function
SyntaxError: Unexpected token '...'
Error
  at node_modules/react-dom/cjs/react-dom-server-legacy.node.development.js:6446:15`],
  ['a crash of Node', CRASH, 'The program says:\nError [ENOENT]'],
  ['a stack through packages', STACK, 'The program says:\nError\n  at node_modules/zod/v4/core/parse.js:20:15'],
  ['Vite', `error during build:\n[vite]: Rollup failed to resolve import "@acme/private" from "C:/Users/jane/Acme Shop/src/main.ts".`, 'The program says:\nRollup failed to resolve import "..."'],
  ['npm', 'npm error code ERESOLVE\nnpm error While resolving: acme-shop@1.0.0\nnpm error command failed: node pay-jane.js', 'The program says:\nnpm error code ERESOLVE'],
])('the output of %s keeps what its tools say, and nothing of the project', (_name, output, kept) => {
  expect(read(output)).toBe(kept);
  expect(read(output.replaceAll('\n', '\r\n'))).toBe(kept);
});

test.each([
  ['a test that only compares values', 'AssertionError: expected 1 to be 2\n ❯ src/a.test.ts:3:1'],
  ['an error that the project throws', 'InvoiceError: Jane owes 3\n    at pay (C:/shop/src/a.ts:3:1)\n    at run (C:/shop/node_modules/zod/index.js:1:1)'],
  ['an error without a stack', 'Error: customer 12 has no iban'],
  ['an error far above a stack of something else', 'Error: customer 12\n\n    at run (C:/shop/node_modules/zod/index.js:1:1)'],
  ['an error from a package that is not public', 'Error: no iban\n    at ask (C:/shop/node_modules/@acme/private/index.js:1:1)'],
  ['words of the project that only sound like an error', 'failed to pay the invoice of customer 12\nerror: no iban'],
  ['source with an error in it', '  12 | throw new Error("no iban for Jane")\n- error one\n+ error two'],
  ['nothing', ''],
])('nothing is left to look up in %s', (_name, output) => {
  expect(read(output)).toBe('');
});

test.each([
  ['an address with a password', 'connect to postgres://jane:pw@db.example.test/invoices failed'],
  ['an e-mail', 'sent by anna@example.test now'],
  ['an address in numbers', 'no answer of 10.1.2.3:5432 now'],
  ['a path with a space', String.raw`can not read D:\Big Client\secret plan\list.sql`],
  ['a path of another system', 'can not read /home/anna/big client/list.sql'],
  ['a path in the project', 'can not read clients/bigone/list.sql'],
  ['an expression', 'Invalid call of prisma.client.findMany now'],
  ['a value', 'found { client: { owes: 3 } } and [ bigone ]'],
  ['a value after a colon', 'No element with the text: client bigone'],
  ['a value in brackets', 'No such object (found client bigone)'],
  ['a long number', 'No row 4915112345678'],
  ['a quote that does not end', `Unknown 'client bigone`],
  ['quotes in quotes', `Unknown 'Anna's "client" bigone' now`],
  ['the name of the project in other writing', 'Bad AcmeShop, ACME_SHOP and acmeLedger'],
])('an error of a public package comes without %s', (_name, message) => {
  const said = read(`Error: ${message}\n    at run (C:/x/node_modules/zod/index.js:1:1)`);
  expect(said).toContain('node_modules/zod/index.js:1:1');
  expect(said).not.toMatch(/jane|anna|bigone|client|pw|example|10\.1|acme|shop|invoices|owes|\d{5}/i);
});

test.each([
  ['ESLint about a member', '  3:1  error  Unsafe member access .globexRebate on an `any` value  @typescript-eslint/no-unsafe-member-access'],
  ['ESLint about an import', "  3:1  error  getGlobexDiscount not found in './globex'  no-undef"],
  ['a database', "SqliteError: table globex_customers has no column named vat_id\n    at run (C:/x/node_modules/zod/index.js:1:1)"],
  ['a type with a name in two quotes', "src/a.ts(1,1): error TS2353: Object literal may only specify known properties, and ''(Globex Secret)'' does not exist in type 'Css'."],
  ['a property like an option', "src/a.ts(1,1): error TS2339: Property 'x' does not exist on type 'Css'.\n  Property '--globexBlue' does not exist on type 'Css'."],
  ['an error class of the project', 'GlobexOrderError: no stock\n    at run (C:/x/node_modules/zod/index.js:1:1)'],
  ['a code of the project', 'Error [ERR_GLOBEX_REBATE]: ERR_GLOBEX_REBATE SQLITE_GLOBEX\n    at run (C:/x/node_modules/zod/index.js:1:1)'],
  ['a server', 'Error: getaddrinfo ENOTFOUND globex-db\n    at run (C:/x/node_modules/zod/index.js:1:1)'],
  ['a module in a folder with the name of a package', "Error: Cannot find module 'react/globex-bank-import'"],
  ['a type with text in it', `src/a.ts(1,1): error TS2322: Type '"a' Globex secret 'b"' is not assignable to type 'number'.`],
  ['properties that are missing', "src/a.ts(1,1): error TS2739: Type '{}' is missing the following properties from type 'Invoice': globexIban, vat_id"],
])('the words of %s stay here, and something to look up is left', (_name, output) => {
  expect(read(output)).not.toMatch(/globex|vat|secret/i);
  expect(read(output)).not.toBe('');
});

test('a rule that is not one of ESLint or of a public plugin can be one of the project', () => {
  expect(read('  3:10  error  Do not import this  no-globex-import\n  4:1  error  Ask first  globex/no-import')).toBe('');
});

test.each([
  ['a private package inside a public one', 'Error: no\n    at run (C:/x/node_modules/zod/node_modules/@globex/rates/secret.js:1:2)', ''],
  ['a private package in a folder with capitals', 'Error: no\n    at run (C:/x/node_modules/zod/Node_Modules/@globex/rates/secret.js:1:2)', ''],
  ['a folder that only ends like node_modules', 'Error: no\n    at run (C:/x/globex_node_modules/zod/secret.ts:1:2)', ''],
  ['a property with the name of a package', "src/a.ts(1,1): error TS2339: Property 'zod' does not exist on type 'Globex'.", 'typescript says:\nerror TS2339'],
  ['a variable with the name of a package', "ReferenceError: Cannot access 'zod' before initialization", "The program says:\nReferenceError: Cannot access '...' before initialization"],
  ['a path that leaves a public package', 'Error: no\n    at run (C:/x/node_modules/zod/../../src/globex/secret.ts:1:2)', ''],
  ['a module that Node does not have', "Error: Cannot find module 'node:globex'", "The program says:\nCannot find module '...'"],
  ['a code of npm that does not exist', 'npm error code EGLOBEX', ''],
  ['a rule that somebody added to a public plugin', '  3:1  error  No  react-hooks/no-globex', 'These rules of eslint failed:\na rule of eslint-plugin-react-hooks'],
])('%s is not named', (_name, output, kept) => {
  expect(read(output)).toBe(kept);
});

test.each([
  ['a known code with the project first in the stack', 'Error [ERR_REQUIRE_ESM]: require() of ES Module C:/x/globex.js not supported\n    at run (C:/x/src/globex.ts:1:2)', 'The program says:\nError [ERR_REQUIRE_ESM]'],
  ['what a package does not export', "Error [ERR_PACKAGE_PATH_NOT_EXPORTED]: Package subpath './globex' is not defined by \"exports\" in C:/x/node_modules/zod/package.json\n    at run (node:internal/modules:1:2)", 'The program says:\nError [ERR_PACKAGE_PATH_NOT_EXPORTED]'],
  ['a module of Node', "Error: Cannot find module 'node:sqlite'", "The program says:\nCannot find module 'node:sqlite'"],
  ['a busy file of npm', 'npm error code EBUSY', 'The program says:\nnpm error code EBUSY'],
  ['a rule about the format', '  3:1  error  Missing semicolon  semi', 'These rules of eslint failed:\nsemi'],
  ['a package inside another one', 'Error: no\n    at run (C:/x/node_modules/@globex/rates/node_modules/zod/index.js:1:2)', 'The program says:\nError\n  at node_modules/zod/index.js:1:2'],
])('%s is something to look up', (_name, output, kept) => {
  expect(read(output)).toBe(kept);
});

test('a short name is left out only as a word of its own', () => {
  const short: Own = { ...own, names: ['zo'] };
  expect(publicFailure('Error: no\n    at run (node_modules/zod/zo.js:1:1)', short)).toBe('The program says:\nError\n  at node_modules/zod/....js:1:1');
});

test('a long list is cut, and the same line counts once', () => {
  const error = (code: number) => `src/a.ts(1,1): error TS${2000 + code}: Cannot find name 'x'.`;
  expect(read(`${error(1)}\n${error(1)}`).split('\n')).toHaveLength(2);
  expect(read(Array.from({ length: 200 }, (_, i) => error(i)).join('\n')).split('\n')).toHaveLength(31);
});

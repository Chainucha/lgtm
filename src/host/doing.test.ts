import { expect, test } from 'vitest';
import { doingOf } from './doing.ts';

test.each([
  ['Bash', 'npm test', 'Runs npm test'],
  ['Bash', 'cd /c/code/shop && npm run typecheck 2>&1 | tail', 'Runs npm run typecheck'],
  ['Bash', 'cd "C:/my code/shop"; git status -s', 'Runs git status'],
  ['Bash', 'PORT=4600 node scripts/serve.ts', 'Runs node'],
  ['PowerShell', 'Get-ChildItem C:\\code', 'Runs a command'],
  ['Bash', 'grep -rn "x" src', 'Runs grep'],
  ['Edit', 'C:\\code\\shop\\src\\Sidebar.tsx', 'Edits Sidebar.tsx'],
  ['Read', 'C:/code/shop.worktrees/task-3/README.md', 'Reads README.md'],
  ['Read', 'C:/Users/me/Documents/my-lawyer.txt', 'Reads a file'],
  ['Read', 'C:/code/shop-private/plan.md', 'Reads a file'],
  ['Write', 'C:/code/shop/src/half-a-na', 'Writes a file'],
  ['Grep', 'anything', 'Searches the code'],
  ['Agent', 'Look at the queue', 'Starts a helper'],
  ['SomethingNew', 'anything', ''],
  [null, null, ''],
])('%s with %j says %j', (tool, input, words) => {
  expect(doingOf(tool, input, 'C:/code/shop')).toBe(words);
});

test.each([
  ['Bash', 'API_KEY=s3cretvalue curl https://shop.example'],
  ['Bash', 'API_KEY="s3cretvalue two" npm test'],
  ['Bash', 'TOKEN=$(cat s3cretvalue) npm test'],
  ['Bash', 'curl -H "Authorization: Bearer s3cretvalue" https://me:s3cretvalue@shop.example'],
  ['Bash', 's3cretvalue'],
  ['Bash', 'PASS=abc\\ git two'],
  ['Bash', 'export KEY="abc; git two x"; npm test'],
  ['Bash', "echo 'abc && npm run two'"],
  ['Bash', 'export KEY=abc\\; git two'],
  ['Bash', 'export KEY=$(cat abc; git two x)'],
  ['Bash', 'export KEY="a\\"b; git two x"'],
  ['Bash', `export NOTE="it's" KEY='abc; git two x'`],
  ['Bash', 'echo <<EOF\ngit two x\nEOF'],
  ['PowerShell', 'echo <#\ngit two x\n#>'],
  ['Bash', 'cd "a\\"b; git two x"'],
  ['Bash', 'npm s3cretvalue'],
  ['Bash', 'git clone https://s3cretvalue@github.com/a/b'],
  ['Bash', 'export KEY=s3cretvalue; psql postgres://me:s3cretvalue@db'],
  ['Read', 'C:/code/shop/.env.s3cretvalue'],
  ['WebFetch', 'https://shop.example/?key=s3cretvalue'],
  ['Grep', 's3cretvalue'],
  ['s3cretvalue', 's3cretvalue'],
])('%s with %j lets no secret out', (tool, input) => {
  expect(doingOf(tool, input, 'C:/code/shop')).not.toMatch(/s3cret|example|two/);
});

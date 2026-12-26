import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runChecks } from '../../src/checks/checks.ts';
import { quick, withMerge } from '../../src/core/loop.ts';
import type { Shows } from '../../src/core/proof.ts';
import { READY_MADE } from '../../src/core/ready-made.ts';
import type { Decision, NotDone, Part, Risk, TaskEvent } from '../../src/core/task.ts';
import { openStore, type Store } from '../../src/store/store.ts';
import { createTestLists } from '../../src/store/test-lists.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const now = Date.now();
const PROJECTS = ['shop', 'gamerank', 'reff-menu'];
const TYPES = { name: 'Types', run: `node -e "console.log('no errors')"`, minutes: 1 };
const TESTS = { name: 'Tests', run: 'node junit.mjs {results}', minutes: 1 };

const git = (folder: string, ...args: string[]) =>
  execFileSync('git', ['-C', folder, '-c', 'user.name=Demo', '-c', 'user.email=demo@example.com', '-c', 'core.autocrlf=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

function write(folder: string, files: Record<string, string>) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), text);
  }
}

type Look = { background?: string; ink?: string; card?: string; accent?: string; gap?: number; title?: string; extra?: string };
/** A small page that looks different on a phone and on a computer. */
function page({ background = '#f4f4f7', ink = '#16161a', card = '#fff', accent = '#3dffd0', gap = 16, title = 'Top games this week', extra = '' }: Look = {}): string {
  const cards = Array.from({ length: 9 }, (_, i) => `<article><h3>${i + 1}. Dream Maze ${i + 1}</h3><p>A maze that rewrites itself.</p><button>${gap > 16 ? 'Play now' : 'Open'}</button></article>`);
  return `<!doctype html>
<meta name=viewport content="width=device-width">
<style>
*{box-sizing:border-box}
body{margin:0;font:16px system-ui;background:${background};color:${ink}}
header{padding:28px;font-size:28px;font-weight:700}
main{display:grid;gap:${gap}px;padding:0 28px 28px;grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}
article{background:${card};border-radius:14px;padding:20px}
button{background:${accent};border:0;border-radius:14px;padding:10px 18px;font-weight:600}
${extra}
</style>
<header>${title}</header>
<main>
${cards.join('\n')}
</main>
`;
}

/** Runs the tests listed in tests.txt. A name that starts with "!" fails. */
const JUNIT = `import { existsSync, readFileSync, writeFileSync } from 'node:fs';
const tests = existsSync('tests.txt') ? readFileSync('tests.txt', 'utf8').trim().split('\\n') : ['starts'];
const failed = tests.filter((name) => name.startsWith('!')).map((name) => name.slice(1));
const cases = tests.map((name) => name.startsWith('!') ? \`<testcase name="\${name.slice(1)}"><failure/></testcase>\` : \`<testcase name="\${name}"></testcase>\`);
writeFileSync(process.argv[2], \`<testsuites>\${cases.join('')}</testsuites>\`);
if (failed.length) {
  console.log(\`FAIL \${failed.join(', ')}\\n  expected 20 rows, got 19\`);
  process.exit(1);
}
console.log(\`\${tests.length} tests passed\`);
`;

function makeProject(name: string, home: string, code: string): string {
  const folder = join(code, name);
  write(folder, {
    'package.json': `{"name":"${name}","private":true}\n`,
    'page.html': page(),
    'src/filter.js': 'export const filter = (rows) => rows;\n',
    'src/price.js': 'export function price(value) {\n  return value;\n}\n',
    'junit.mjs': JUNIT,
  });
  git(folder, 'init', '-q', '-b', 'main');
  git(folder, 'add', '.');
  git(folder, 'commit', '-qm', 'Start');
  const checks = [TYPES, TESTS].map(({ name, run, minutes }) => `  - name: ${name}\n    run: ${run}\n    minutes: ${minutes}`).join('\n');
  write(join(home, 'projects'), { [`${name}.yaml`]: `name: ${name}\nfolder: ${folder.replaceAll('\\', '/')}\nteam: ${name === 'reff-menu' ? 'design' : 'build'}\nchecks:\n${checks}\n` });
  return folder;
}

type NewTask = {
  project: string;
  title: string;
  /** A pair is a decision that follows from an earlier one, by its number. */
  decisions: (string | [under: number, text: string])[];
  parts?: [risk: Risk, name: string, more?: Pick<Partial<Part>, 'changesDatabase' | 'decisions' | 'after'>][];
  team?: 'build' | 'design';
  quickly?: boolean;
  ago: number;
  after?: number[];
  files?: Record<string, string>;
  tests?: string[];
  shows?: Shows[];
  then: (go: Go) => Promise<void> | void;
};
type Go = ReturnType<typeof goOn>;

type Place = { store: Store; lists: ReturnType<typeof createTestLists>; home: string; id: number; root: string; folder: string };

/** What can happen to a task after its start. Each thing takes a number of minutes. */
function goOn({ store, lists, home, id, root, folder }: Place, { project, title, ago, files = {}, tests = [], shows = [] }: NewTask) {
  let at = now - ago;
  let run = 0;
  const tip = () => git(folder, 'rev-parse', 'HEAD');
  const record = (event: TaskEvent) => store.record(id, event, at);
  const starts = () => {
    record({ kind: 'started' });
    run++;
  };
  record({ kind: 'place-ready' });
  store.setBase(id, tip(), at);
  return {
    record,
    pass(minutes: number, why = 'It follows the plan', notDone?: NotDone[]) {
      starts();
      record({ kind: 'launched', run, agent: { terminal: `a${id}${run}`, pane: `a${id}${run}` } });
      at += minutes * MINUTE;
      record({ kind: 'passed', run, why, proof: [], ...(notDone && { notDone }) });
    },
    write(more: Record<string, string> = {}, all = tests) {
      write(folder, { ...files, ...more, 'tests.txt': `${['starts', ...all].join('\n')}\n` });
      git(folder, 'add', '.');
      git(folder, 'commit', '-qm', title);
    },
    async check(minutes = 2) {
      starts();
      const found = await runChecks({
        run, folder, checks: [TYPES, TESTS], shows, proofFolder: join(home, 'proof', String(id), String(run)), clean: (text) => text, signal: new AbortController().signal,
        keepTests: (version, list) => lists.save(project, version, list),
      });
      at += minutes * MINUTE;
      const [types, all] = found.checks as [typeof found.checks[0] & {}, typeof found.checks[0] & {}];
      store.saveEvidence(id, { ...found, at, commit: tip(), base: store.task(id).base!, checks: [{ ...types, seconds: 6 }, { ...all, seconds: 48 }] });
      record(all.ok
        ? { kind: 'passed', run, why: 'All checks passed', proof: ['Types passed in 6 s', `Tests passed in 48 s, ${all.tests!.passed} tests passed and 0 failed`] }
        : { kind: 'failed', run, why: 'Failed: Tests', proof: ['Types passed in 6 s', `Tests failed in 48 s:\n${all.end}`] });
    },
    wait(minutes: number) {
      at += minutes * MINUTE;
    },
    yes: (parts: string[]) => record({ kind: 'approved', parts, commit: tip() }),
    askForChanges(why: string) {
      store.comment(id, 'd1', why, at);
      store.sendComments(id);
      record({ kind: 'changes-requested', why });
    },
    /** An agent works on it now, or waits for a permission. */
    agentWorks(waiting = false) {
      starts();
      record({ kind: 'launched', run, agent: { terminal: `a${id}`, pane: `s-task-${id}` } });
      record({ kind: 'given', run });
      store.heard(id, waiting, now);
    },
    /** Your terminal works on it now. */
    terminalWorks() {
      starts();
      record({ kind: 'given', run });
    },
    begins: (part: number) => record({ kind: 'part-worked', part, done: false }),
    finishes: (part: number) => record({ kind: 'part-worked', part, done: true }),
    merge() {
      git(root, 'merge', '-q', '--no-ff', '-m', `Merge lgtm task ${id}: ${title}`, `lgtm/task-${id}`);
      lists.save(project, git(root, 'rev-parse', 'main^{tree}'), { ran: ['starts', ...tests], skipped: [] });
    },
  };
}

const test = (decision: number, what: string): Shows => ({ decision: `d${decision}`, kind: 'test', what });
const design = (decision: number, name: string, what: string): Shows => ({ decision: `d${decision}`, kind: 'design', name, what });

/** Makes three small Git projects and a home of lgtm with made-up work in every state. Later pictures and checks name the tasks by number, so new ones come at the end. */
export async function seed(demo: string) {
  const home = join(demo, 'home');
  const code = join(demo, 'code');
  const claude = join(demo, 'claude');
  write(claude, Object.fromEntries(['tech-lead', 'ux-ui-designer', 'code-reviewer', 'researcher', 'adviser'].map((name) => [`agents/${name}.md`, `---\nname: ${name}\ndescription: Made up for the demo\n---\n`])));
  mkdirSync(join(home, 'teams'), { recursive: true });
  const folders = Object.fromEntries(PROJECTS.map((name) => [name, makeProject(name, home, code)]));
  const lists = createTestLists(home);
  const store = openStore(join(home, 'lgtm.db'), { limits: { agentsAtOnce: 99, openTasksPerProject: 99 }, secretsOf: () => [] });

  async function task(one: NewTask): Promise<number> {
    const { project, title, decisions, parts = [], team = 'build', quickly = false, ago, after = [], then } = one;
    const id = store.nextId();
    const root = folders[project]!;
    const folder = `${root}.worktrees/task-${id}`;
    git(root, 'worktree', 'add', '-q', '-b', `lgtm/task-${id}`, folder, 'main');
    const { name, adviser, steps } = READY_MADE[team]!;
    store.create({
      project, title, after, team: name, terminal: `term-${id}`,
      decisions: decisions.map((text, i): Decision => (typeof text === 'string' ? { id: `d${i + 1}`, text } : { id: `d${i + 1}`, text: text[1], after: `d${text[0]}` })),
      parts: parts.map(([risk, name, more], i): Part => ({ id: `p${i + 1}`, name, risk, changesDatabase: false, ...more })),
      loop: withMerge(quickly ? quick({ adviser, steps }) : { adviser, steps }),
      place: { kind: 'copy', folder, branch: `lgtm/task-${id}`, address: `task-${id}.localhost`, firstPort: 4600 + id * 10 },
    }, now - ago);
    await then(goOn({ store, lists, home, id, root, folder }, one));
    return id;
  }

  // 1 to 3 have ended.
  await task({
    project: 'shop', title: 'Put the prices in the list', ago: 30 * HOUR,
    decisions: ['The list shows the price of each game'],
    tests: ['shows the price'], shows: [test(1, 'shows the price')],
    files: { 'src/price.js': 'export function price(value) {\n  return `${value} baht`;\n}\n' },
    async then(go) {
      go.pass(6);
      go.write();
      go.pass(14);
      await go.check();
      go.wait(35);
      go.yes([]);
      go.pass(5, 'No problems found');
      go.pass(2, 'All checks passed, together with the newest main');
      go.merge();
      go.pass(0, 'The work is in main on this computer. lgtm did not push it');
    },
  });
  await task({
    project: 'gamerank', title: 'Ranking page loads twice as fast', ago: 52 * HOUR,
    decisions: ['Pictures load only when you scroll to them', 'The first page has 20 games'],
    parts: [['low', 'Load pictures late'], ['low', 'Shorter first page'], ['medium', 'Measure both together', { after: ['p1', 'p2'] }]],
    tests: ['loads pictures late', 'first page has 20 games'], shows: [test(1, 'loads pictures late'), test(2, 'first page has 20 games')],
    files: { 'src/filter.js': 'export const filter = (rows) => rows.slice(0, 20);\n' },
    async then(go) {
      go.pass(8);
      go.write({}, ['loads pictures late', '!first page has 20 games']);
      go.pass(20);
      await go.check();
      go.write();
      go.pass(9, 'The page needs half the time', []);
      await go.check();
      go.wait(120);
      go.yes(['p1', 'p2', 'p3']);
      go.pass(7, 'No problems found');
      go.pass(2);
      go.merge();
      go.pass(0);
    },
  });
  await task({
    project: 'reff-menu', title: 'Try a menu with tabs', ago: 74 * HOUR, team: 'design',
    decisions: ['Tabs for food and drinks'],
    then(go) {
      go.pass(5);
      go.record({ kind: 'abandoned', why: 'Tabs hide half of the menu' });
    },
  });

  // 4 and 5 are yours to check. Task 5 comes back after a change request.
  await task({
    project: 'shop', title: 'Home page designs', team: 'design', ago: 95 * MINUTE,
    decisions: ['Three versions of the home page to choose from', 'Playing a game stays one click away'],
    parts: [['low', 'Home page look']],
    files: {
      'design/a.html': page({ gap: 20 }),
      'design/b.html': page({ background: '#15171c', ink: '#f3f4f6', card: '#23262e', accent: '#ffb454', gap: 12 }),
      'design/c.html': page({ background: '#3b2fff', ink: '#fff', card: '#5145ff', accent: '#fff', gap: 28, extra: 'h3{font-size:26px}' }),
    },
    tests: ['one click starts a game'],
    shows: [design(1, 'A: calm cards', 'design/a.html'), design(1, 'B: dark list', 'design/b.html'), design(1, 'C: big and bold', 'design/c.html'), test(2, 'one click starts a game')],
    async then(go) {
      go.pass(9);
      go.write();
      go.pass(31);
      await go.check();
    },
  });
  await task({
    project: 'gamerank', title: 'Moderators can fix a wrong Genre', ago: 5 * HOUR,
    decisions: [
      'A moderator changes the Genre from the queue, without opening the game',
      [1, 'The old Genre stays in the history, with who changed it and when'],
      [1, 'Two moderators who change the same game at once get a message and lose nothing'],
      'Screening form: the Tier and Content radio groups carry their error for screen readers, as the text fields already do, and a failed submit is announced\nWith role=alert, and "Fix the marked fields." when only field errors exist.',
      [4, 'The queue shows the raw name when a Genre is not in the list'],
    ],
    parts: [['high', 'Genre history table and the race between two moderators', { changesDatabase: true, decisions: ['d2', 'd3'] }], ['medium', 'Genre menu in the queue', { after: ['p1'] }], ['low', 'Screening form errors'], ['low', 'Raw Genre name', { after: ['p2'] }]],
    files: {
      'src/filter.js': 'export const filter = (rows, genre) => (genre ? rows.filter((row) => row.genre === genre) : rows);\n',
      'src/history.js': 'export function remember(change) {\n  const row = { ...change, at: Date.now() };\n  return db.insert("genre_history", row);\n}\n\nexport const last = (game) => db.first("genre_history", { game });\n',
      'src/queue.js': `${Array.from({ length: 60 }, (_, i) => `export const row${i + 1} = (game) => ({ id: game.id, line: ${i + 1} });`).join('\n')}\n`,
      'page.html': page({ gap: 24, title: 'Queue' }),
    },
    tests: ['changes the genre from the queue', 'keeps the old genre', 'tells the second moderator', 'reads the errors out'],
    shows: [test(1, 'changes the genre from the queue'), design(1, 'Queue', 'page.html'), test(2, 'keeps the old genre'), test(3, 'tells the second moderator'), test(4, 'reads the errors out')],
    async then(go) {
      go.pass(11);
      go.write();
      go.pass(55, 'All five decisions are built, tests first');
      await go.check(3);
      go.wait(15);
      go.askForChanges('Put the menu beside the name, not under it');
      go.write({ 'page.html': page({ gap: 24, title: 'Queue', accent: '#ffd23d' }) });
      go.pass(12, 'The menu stands beside the name', [{ part: 'p4', text: 'only the queue shows the raw name, the other lists still show nothing' }]);
      await go.check(3);
    },
  });

  // 6 stopped, 7 asks, 8 and 9 are at work, 10 asks for a permission, and 11 waits for 6.
  const stopped = await task({
    project: 'gamerank', title: 'Import the scores from the old site', ago: 3 * HOUR,
    decisions: ['Every score from before 2024 is imported', 'A score that exists already is skipped'],
    parts: [['high', 'Import']],
    files: { 'src/import.js': 'export const rows = 19;\n' },
    tests: ['skips a score that exists', '!imports 20 rows'], shows: [test(1, 'imports 20 rows'), test(2, 'skips a score that exists')],
    async then(go) {
      go.pass(7);
      go.write();
      go.pass(25);
      await go.check();
      go.write({ 'src/import.js': 'export const rows = 18 + 1;\n' });
      go.pass(16);
      await go.check();
      go.record({ kind: 'advised', ask: 1, text: 'Both tries changed the loop, but the test file has a header line that is counted as a score.\n\n1. Skip the first line of the file.\n2. Then run the test again before changing anything else.' });
    },
  });
  await task({
    project: 'reff-menu', title: 'Menu with prices from the sheet', team: 'design', ago: 80 * MINUTE,
    decisions: ['Prices come from the sheet, once an hour', 'The café sees when the sheet was read last'],
    parts: [['medium', 'Read the sheet once an hour'], ['low', 'Show when it was read', { after: ['p1'] }]],
    then(go) {
      go.pass(8);
      go.terminalWorks();
      go.begins(1);
      go.record({ kind: 'asked', question: 'What should the menu show when the sheet can’t be read: the last prices, or no prices?', options: ['The last prices, with their time', 'No prices'] });
    },
  });
  await task({
    project: 'shop', title: 'Search that forgives typing mistakes', ago: 26 * MINUTE,
    decisions: ['A search finds the game with one wrong letter', 'Results appear while you type'],
    parts: [['medium', 'Search'], ['low', 'Results while typing']],
    then(go) {
      go.pass(7);
      go.terminalWorks();
    },
  });
  await task({
    project: 'gamerank', title: 'Weekly mail to game makers', ago: 12 * MINUTE,
    decisions: ['One mail each Monday, with the place of each game', 'A maker can stop the mail with one click'],
    then: (go) => go.agentWorks(),
  });
  await task({
    project: 'shop', title: 'Pay with PromptPay', ago: 50 * MINUTE,
    decisions: ['A QR code for each order', 'The order is paid only when the bank says so'],
    parts: [['high', 'Payment'], ['low', 'QR code']],
    files: { 'src/pay.js': 'export const pay = (order) => qr(order);\n' },
    tests: ['makes a QR code', 'waits for the bank'], shows: [test(1, 'makes a QR code'), test(2, 'waits for the bank')],
    async then(go) {
      go.pass(9);
      go.write();
      go.pass(22);
      await go.check();
      go.wait(4);
      go.yes(['p2']);
      go.yes(['p1']);
      go.agentWorks(true);
    },
  });
  await task({
    project: 'gamerank', title: 'Show what the import skipped', ago: 90 * MINUTE, after: [stopped], quickly: true,
    decisions: ['A list of skipped scores, with the reason'],
    then: () => {},
  });

  // The smallest review, and a large one: 1 without proof, 2 to judge and 7 proven.
  await task({
    project: 'reff-menu', title: 'Bigger prices on the menu', ago: 40 * MINUTE, quickly: true,
    decisions: ['The price is as large as the name of the dish'],
    files: { 'page.html': page({ title: 'Menu', accent: '#ffd23d' }) },
    shows: [{ decision: 'd1', kind: 'design', name: 'Menu', what: 'page.html' }],
    async then(go) {
      go.write();
      go.pass(12);
      await go.check(1);
    },
  });
  const rules = ['A name has at most 40 letters', 'Two players can’t have the same name', 'A name with only spaces is refused', 'Old names stay in old results', 'The new name shows in every list', 'A change is possible once a week', 'Bad words are refused'];
  await task({
    project: 'gamerank', title: 'Players choose their own name', ago: 70 * MINUTE,
    decisions: ['The name can be changed on the profile page', 'The profile page shows the old name for a week', ...rules, 'The mail to a player uses the new name'],
    parts: [['medium', 'Names'], ['low', 'Profile page']],
    files: { 'profile.html': page({ title: 'Your profile', gap: 20 }), 'old-name.html': page({ title: 'Was: Maze Fan', background: '#15171c', ink: '#f3f4f6', card: '#23262e' }) },
    tests: rules,
    shows: [design(1, 'Profile', 'profile.html'), design(2, 'Profile with the old name', 'old-name.html'), ...rules.map((name, i) => test(i + 3, name))],
    async then(go) {
      go.pass(8);
      go.write();
      go.pass(40, 'All ten decisions are built');
      await go.check();
    },
  });

  // One with every kind of work on its parts, and one that came back to your terminal.
  await task({
    project: 'shop', title: 'Filter rankings without a reload', ago: 45 * MINUTE,
    decisions: ['A link opens the list with the same filters', 'The list changes without a reload', 'The old genre column goes away'],
    parts: [
      ['low', 'Keep the filters in the link', { decisions: ['d1'] }],
      ['medium', 'Filter rankings on the server', { after: ['p1'] }],
      ['low', 'Build the filter bar', { after: ['p1'] }],
      ['medium', 'Update the list without a reload', { decisions: ['d2'], after: ['p2', 'p3'] }],
      ['high', 'Remove the old genre column', { changesDatabase: true, decisions: ['d3'], after: ['p4'] }],
    ],
    then(go) {
      go.pass(6, 'Five parts, and two of them can go side by side');
      go.terminalWorks();
      go.wait(15);
      go.finishes(1);
      go.wait(2);
      go.begins(2);
    },
  });
  await task({
    project: 'reff-menu', title: 'Guests can share a dish as a picture, with its name in Thai and English, the price of today and a link back to the menu', ago: 52 * MINUTE,
    decisions: ['The picture has the name of the dish in Thai and English', 'It works without an account'],
    parts: [['low', 'Draw the picture'], ['low', 'ปุ่มแชร์ในหน้าเมนู', { after: ['p1'] }]],
    tests: ['!draws the Thai name', 'needs no account'], shows: [test(1, 'draws the Thai name'), test(2, 'needs no account')],
    async then(go) {
      go.pass(7, 'Two parts, one after the other');
      go.write();
      go.pass(31, 'Every dish has a picture and a button', []);
      await go.check();
      go.wait(1);
      go.terminalWorks();
      go.wait(3);
      go.begins(1);
    },
  });

  const failed = store.history(2).find(({ went }) => went === 'badly');
  store.close();
  if (!failed) throw new Error('Task 2 should have failed once');
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  const lineId = db.prepare("SELECT id FROM history WHERE task_id = 2 AND went = 'badly' LIMIT 1").get()!.id as number;
  const add = db.prepare('INSERT INTO lessons (project, kind, text, cause, task_id, line_id, at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  add.run('gamerank', 'avoid', 'Do not count rows before the list is filtered', 'The test counted 19 of 20 rows', 2, lineId, now - 40 * HOUR);
  add.run('shop', 'keep', 'Write the test for the price first, then the price', null, 1, lineId, now - 28 * HOUR);
  db.close();
  return { home, code, claude };
}

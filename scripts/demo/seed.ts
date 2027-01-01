import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { setImmediate } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { runChecks } from '../../src/checks/checks.ts';
import { differenceOf } from '../../src/checks/differences.ts';
import { takePictures } from '../../src/checks/pictures.ts';
import type { Link } from '../../src/core/links.ts';
import { contested, isAgent, looped, quick, withMerge } from '../../src/core/loop.ts';
import { FIRST_MODELS, modelFor, type Models, riskIn } from '../../src/core/models.ts';
import type { Against, Shows, ShowsResult } from '../../src/core/proof.ts';
import { READY_MADE } from '../../src/core/ready-made.ts';
import type { Group } from '../../src/core/split.ts';
import { type Decision, type MateEvent, type NotDone, type Part, type Risk, stepOf, type Task, type TaskEvent } from '../../src/core/task.ts';
import { addReadyMadeTeams, readTeam } from '../../src/store/files.ts';
import { openStore, type Store } from '../../src/store/store.ts';
import { readTeamFiles, saveTeam } from '../../src/store/teams.ts';
import { createTestLists } from '../../src/store/test-lists.ts';
import { chatOf } from './scene.ts';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const now = Date.now();
const PROJECTS = ['shop', 'gamerank', 'reff-menu'];
const TYPES = { name: 'Types', run: `node -e "console.log('no errors')"`, minutes: 1 };
const TESTS = { name: 'Tests', run: 'node junit.mjs {results}', minutes: 1 };
/** The agents, with the model in their files. */
const AGENTS: Record<string, string | null> = { 'tech-lead': 'opus', 'ux-ui-designer': 'opus', 'code-reviewer': 'opus', researcher: 'sonnet', adviser: null, builder: null };
const RAN: Record<string, string> = { haiku: 'claude-haiku-5-5', sonnet: 'claude-sonnet-5', opus: 'claude-opus-5-6' };

const git = (folder: string, ...args: string[]) =>
  execFileSync('git', ['-C', folder, '-c', 'user.name=Demo', '-c', 'user.email=demo@example.com', '-c', 'core.autocrlf=false', ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

function write(folder: string, files: Record<string, string>) {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true });
    writeFileSync(join(folder, name), text);
  }
}

type Look = { background?: string; ink?: string; card?: string; accent?: string; gap?: number; title?: string; extra?: string; /** The size of the price, in px. */ price?: number; /** Where the menu for the Genre stands. */ genre?: 'under' | 'beside'; banner?: string };
/** A small page that looks different on a phone and on a computer. */
function page({ background = '#f4f4f7', ink = '#16161a', card = '#fff', accent = '#3dffd0', gap = 16, title = 'Top games this week', extra = '', price = 0, genre, banner = '' }: Look = {}): string {
  const menu = '<span class=genre>Puzzle ▾</span>';
  const cards = Array.from({ length: 9 }, (_, i) => `<article><h3>${i + 1}. Dream Maze ${i + 1}${genre === 'beside' ? ` ${menu}` : ''}</h3>${genre === 'under' ? menu : ''}<p>A maze with ${(i + 3) * 7} doors.</p>${price ? `<b>${(i + 2) * 15} baht</b>` : ''}<button>${gap > 16 ? 'Play now' : 'Open'}</button></article>`);
  return `<!doctype html>
<meta name=viewport content="width=device-width">
<style>
*{box-sizing:border-box}
body{margin:0;font:16px system-ui;background:${background};color:${ink}}
header{padding:28px;font-size:28px;font-weight:700}
main{display:grid;gap:${gap}px;padding:0 28px 28px;grid-template-columns:repeat(auto-fill,minmax(220px,1fr))}
article{background:${card};border-radius:14px;padding:20px}
b{display:block;height:36px;font-size:${price}px;line-height:28px}
.genre{display:inline-block;border:1px solid currentColor;border-radius:8px;padding:0 6px;font-size:13px;font-weight:400;line-height:20px;vertical-align:top}
.banner{padding:18px 28px;background:#3b2fff;color:#fff;font-weight:600}
button{background:${accent};border:0;border-radius:14px;padding:10px 18px;font-weight:600}
${extra}
</style>
${banner && `<div class=banner>${banner}</div>`}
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

/** The pages of each site before any task. The page "/" is in page.html, and "/cart" is in cart.html. */
const SITES: Record<string, Record<string, string>> = {
  shop: Object.fromEntries(['Cart', 'Help', 'Orders', 'About', 'Games'].map((title) => [`${title.toLowerCase()}.html`, page({ title })])),
  gamerank: { 'queue.html': page({ title: 'Queue' }), 'profile.html': page({ title: 'Your profile' }) },
  'reff-menu': { 'menu.html': page({ title: 'Menu', price: 13 }) },
};
const fileOf = ({ kind, what }: Shows) => (kind === 'page' ? (what === '/' ? 'page.html' : `${what.slice(1)}.html`) : what);

function makeProject(name: string, home: string, code: string): string {
  const folder = join(code, name);
  write(folder, {
    'package.json': `{"name":"${name}","private":true}\n`,
    'page.html': page(),
    ...SITES[name],
    'src/filter.js': 'export const filter = (rows) => rows;\n',
    'src/price.js': 'export function price(value) {\n  return value;\n}\n',
    'junit.mjs': JUNIT,
  });
  git(folder, 'init', '-q', '-b', 'main');
  git(folder, 'add', '.');
  git(folder, 'commit', '-qm', 'Start');
  const checks = [TYPES, TESTS].map(({ name, run, minutes }) => `  - name: ${name}\n    run: ${run}\n    minutes: ${minutes}`).join('\n');
  write(join(home, 'projects'), { [`${name}.yaml`]: `name: ${name}\nfolder: ${folder.replaceAll('\\', '/')}\nteam: ${name === 'reff-menu' ? 'design' : 'build'}\n${name === 'shop' ? 'open_tasks_per_project: 6\n' : ''}checks:\n${checks}\n` });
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
  /** So many rounds on its own. */
  rounds?: number;
  /** So many agents may share its work. */
  swarm?: number;
  ago: number;
  /** Another branch than main. The demo makes it. */
  target?: string;
  after?: Link[];
  files?: Record<string, string>;
  tests?: string[];
  shows?: Shows[];
  /** Why there is no picture from before of a page. */
  noBefore?: Record<string, string>;
  then: (go: Go) => Promise<void> | void;
};
type Go = ReturnType<typeof goOn>;

type Shoot = (file: string) => Promise<string[]>;
const BROWSERS = 4;
const FILES_AT_ONCE = 4;
/** Takes the pictures of a file once, however many tasks show it. Opening a browser takes longer than a picture, so a few files share one. */
function camera(folder: string): Shoot {
  const taken = new Map<string, Promise<string[]>>();
  const waiting: { address: string; done: (files: string[]) => void; fail: (why: unknown) => void }[] = [];
  let open = 0;
  let round = 0;
  mkdirSync(folder, { recursive: true });
  async function work() {
    open++;
    // All that is asked for in this moment comes first, so that the first browser is full too.
    await setImmediate();
    for (let some = waiting.splice(0, FILES_AT_ONCE); some.length; some = waiting.splice(0, FILES_AT_ONCE)) {
      try {
        const pictures = await takePictures(some.map(({ address }) => address), `${++round}`, folder, new AbortController().signal);
        some.forEach(({ done }, i) => done(pictures[i]!.files.map((file) => join(folder, file))));
      } catch (error) {
        for (const { fail } of some) fail(error);
      }
    }
    open--;
  }
  return (file) => {
    const content = createHash('sha256').update(readFileSync(file)).digest('hex');
    const known = taken.get(content);
    if (known) return known;
    const all = new Promise<string[]>((done, fail) => waiting.push({ address: pathToFileURL(file).href, done, fail }));
    taken.set(content, all);
    if (open < BROWSERS) void work();
    return all;
  };
}

type Try = { root: string; folder: string; proof: string; noBefore: Record<string, string>; /** The pictures of the last try, for each page. */ last: Map<string, string[]> };
/** What lgtm saw of the pages of a site and of the steps of a flow. These projects have no site, so the pictures are of the files on main and in the task's folder. */
async function lookAt(shows: Shows, i: number, shoot: Shoot, { root, folder, proof, noBefore, last }: Try): Promise<ShowsResult> {
  const keep = (files: string[], name: string) =>
    files.map((file) => {
      const kept = `${name}-${i + 1}-${basename(file).split('-').slice(2).join('-')}`;
      copyFileSync(file, join(proof, kept));
      return kept;
    });
  const now = await shoot(join(folder, fileOf(shows)));
  const seen: ShowsResult = { ...shows, result: 'passed', note: '', pictures: keep(now, shows.kind) };
  if (shows.kind !== 'page') return seen;
  const before = join(root, fileOf(shows));
  const why = existsSync(before) ? (noBefore[shows.what] ?? '') : 'This page is new';
  const against = (label: Against['label'], files: string[], note = ''): Against => ({
    label, note, pictures: files.length ? keep(files, label === 'Before' ? 'before' : 'last') : now.map(() => null),
    differences: now.map((file, at) => (files[at] ? differenceOf(readFileSync(files[at]), readFileSync(file), { before: 2, now: 2 }) : null)),
  });
  const older = last.get(shows.what);
  last.set(shows.what, now);
  return { ...seen, against: [against('Before', why ? [] : await shoot(before), why), ...(older ? [against('Last try', older)] : [])] };
}

/** One attempt of a contest, where it differs from the others. */
type Attempt = { /** Empty for the usual one of its letter. */ way: string } & Pick<NewTask, 'files' | 'tests' | 'shows' | 'then'>;

type Ground = { store: Store; lists: ReturnType<typeof createTestLists>; home: string; id: number; root: string; folder: string; shoot: Shoot };

/** What can happen to a task after its start. Each thing takes a number of minutes. */
function goOn({ store, lists, home, id, root, folder, shoot }: Ground, { project, title, ago, files = {}, tests = [], shows = [], noBefore = {} }: NewTask) {
  let at = now - ago;
  let run = 0;
  const last = new Map<string, string[]>();
  const tip = () => git(folder, 'rev-parse', 'HEAD');
  const record = (event: TaskEvent) => store.record(id, event, at);
  const starts = () => {
    const task = store.task(id);
    const step = stepOf(task);
    record({ kind: 'started', ...(isAgent(step) && { model: modelFor({ step, yours: task.yourModels, planner: task.plannedModels, models: FIRST_MODELS, risk: riskIn(task.parts), inFile: AGENTS[step.who] ?? null }) }) });
    run++;
  };
  /** An agent did the step, and this is what it ran on. */
  const ends = () => {
    const { state } = store.task(id);
    if (state.kind === 'running' && state.model) record({ kind: 'ran', run, model: 'name' in state.model ? RAN[state.model.name]! : RAN.opus! });
  };
  record({ kind: 'place-ready' });
  store.setBase(id, tip(), at);
  return {
    record,
    /** The plan chooses a model for later steps. */
    plan(minutes: number, models: Models, leftOut: string[] = []) {
      starts();
      record({ kind: 'launched', run, agent: { id: `a${id}${run}`, chat: `a${id}${run}` } });
      at += minutes * MINUTE;
      ends();
      record({ kind: 'models-planned', models, leftOut });
      record({ kind: 'passed', run, why: 'It covers all decisions', proof: [] });
    },
    pass(minutes: number, why = 'It follows the plan', notDone?: NotDone[]) {
      starts();
      record({ kind: 'launched', run, agent: { id: `a${id}${run}`, chat: `a${id}${run}` } });
      at += minutes * MINUTE;
      ends();
      record({ kind: 'passed', run, why, proof: [], ...(notDone && { notDone }) });
    },
    /** A review passes, but would fix these things first. */
    finds(minutes: number, list: string[]) {
      starts();
      record({ kind: 'launched', run, agent: { id: `a${id}${run}`, chat: `a${id}${run}` } });
      at += minutes * MINUTE;
      ends();
      record({ kind: 'remarked', run, why: 'It does what was decided', proof: [`LGTM: passed - It does what was decided\n\n${list.map((one) => `FIX FIRST: ${one}`).join('\n')}`], list });
    },
    write(more: Record<string, string> = {}, all = tests) {
      write(folder, { ...files, ...more, 'tests.txt': `${['starts', ...all].join('\n')}\n` });
      git(folder, 'add', '.');
      git(folder, 'commit', '-qm', title);
    },
    async check(minutes = 2) {
      // The checks of one task may not start while those of another run, so this one starts in the store when the results are here.
      const own = run + 1;
      const proof = join(home, 'proof', String(id), String(own));
      mkdirSync(proof, { recursive: true });
      const isLookedAt = ({ kind }: Shows) => kind === 'page' || kind === 'step';
      const [found, looked] = await Promise.all([
        runChecks({
          run: own, folder, checks: [TYPES, TESTS], shows: shows.filter((one) => !isLookedAt(one)), proofFolder: proof, clean: (text) => text, signal: new AbortController().signal,
          keepTests: (version, list) => lists.save(project, version, list),
        }),
        Promise.all(shows.filter(isLookedAt).map((one, i) => lookAt(one, i, shoot, { root, folder, proof, noBefore, last }))),
      ]);
      starts();
      const inOrder = shows.map((one) => (isLookedAt(one) ? looked : found.shows).shift()!);
      at += minutes * MINUTE;
      const [types, all] = found.checks as [typeof found.checks[0] & {}, typeof found.checks[0] & {}];
      store.saveEvidence(id, { ...found, shows: inOrder, at, commit: tip(), base: store.task(id).base!, checks: [{ ...types, seconds: 6 }, { ...all, seconds: 48 }] });
      record(all.ok
        ? { kind: 'passed', run, why: 'All checks passed', proof: ['Types passed in 6 s', `Tests passed in 48 s, ${all.tests!.passed} tests passed and 0 failed`] }
        : { kind: 'failed', run, why: 'Failed: Tests', failures: (all.tests?.names ?? []).map((name) => ({ kind: 'test', name })), proof: ['Types passed in 6 s', `Tests failed in 48 s:\n${all.end}`] });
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
      record({ kind: 'launched', run, agent: { id: `a${id}`, chat: `s-task-${id}` } });
      store.heard(id, waiting, now);
    },
    /** Your terminal works on it now. */
    terminalWorks() {
      starts();
      record({ kind: 'given', run });
    },
    /** The work is split into these groups of parts. The first one belongs to the agent of the task itself. */
    splits(groups: Group[]) {
      const [first, ...others] = groups;
      const from = tip();
      const mates = others.map((group, i) => {
        const name = `task-${id}-${i + 2}`;
        git(root, 'worktree', 'add', '-q', '-b', `lgtm/${name}`, `${root}.worktrees/${name}`, from);
        return { ...group, place: { kind: 'copy' as const, folder: `${root}.worktrees/${name}`, branch: `lgtm/${name}`, address: `${name}.localhost`, firstPort: 4600 + id * 10 + (i + 1) * 10 } };
      });
      record({ kind: 'split', from, first: first!, mates });
    },
    /** Another agent of the swarm works on it now. */
    mateWorks(mate: number) {
      const of = (event: MateEvent) => record({ kind: 'mate', mate, event });
      of({ kind: 'place-ready' });
      of({ kind: 'started', model: { by: 'default' } });
      of({ kind: 'launched', run: ++run, agent: { id: `a${id}-${mate}`, chat: `s-task-${id}-${mate}` } });
      store.heard(id, false, now, mate);
      return run;
    },
    mateFinishes(mate: number, own: number, why: string, outside: string[] = []) {
      record({ kind: 'mate-done', mate, run: own, tip: tip(), done: { why, proof: [], notDone: [], shows: [], outside } });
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
const claim = (text: string) => (text ? { says: { changed: !text.startsWith('Nothing changed'), text } } : {});
const design = (decision: number, name: string, what: string, says: string): Shows => ({ decision: `d${decision}`, kind: 'design', name, what, ...claim(says) });
const step = (decision: number, name: string, what: string, says: string): Shows => ({ decision: `d${decision}`, kind: 'step', name, what, ...claim(says) });
const onSite = (decision: number, what: string, says = ''): Shows => ({ decision: `d${decision}`, kind: 'page', what, ...claim(says) });

/** What happened, and how many minutes it took. A result has its start before it, and `yes` and `again` are what you said at your check. */
type Past = { project: string; title: string; /** When it began. */ days: number; quickly?: boolean; /** So many minutes in the queue. */ queue?: number; attempts?: 2; did: string };
const PAST: Past[] = [
  { project: 'shop', title: 'Show the basket on every page', days: 82, did: 'pass 5, pass 24, pass 2, yes 31, pass 7, pass 2, pass 1' },
  { project: 'gamerank', title: 'Sort the ranking by week', days: 76, did: 'pass 8, pass 41, fail 3, pass 12, pass 3, yes 840, fail 9, pass 14, pass 3, yes 6, pass 5, pass 2, pass 1' },
  { project: 'reff-menu', title: 'Photos for the drinks', days: 71, quickly: true, did: 'pass 9, pass 1, again 12, pass 6, pass 1, yes 4, pass 1, pass 0' },
  { project: 'shop', title: 'Send the receipt by mail', days: 63, did: 'broke 4, pass 6, ask 55, pass 33, pass 2, yes 95, pass 8, pass 2, pass 1' },
  { project: 'gamerank', title: 'Block names that are not nice', days: 55, queue: 190, did: 'pass 7, pass 29, pass 3, yes 18, fail 11, pass 17, pass 3, yes 9, pass 6, pass 3, pass 1' },
  { project: 'shop', title: 'Try a chat for questions', days: 49, did: 'pass 11, pass 52, fail 3, pass 20, fail 3, stop 240' },
  { project: 'shop', title: 'Free shipping above 500 baht', days: 26, did: 'pass 4, pass 16, pass 2, yes 22, pass 6, pass 2, pass 1' },
  { project: 'gamerank', title: 'Players can report a score', days: 24, attempts: 2, did: 'pass 6, pass 27, pass 2, yes 44, pass 8, pass 2, pass 1' },
  { project: 'reff-menu', title: 'The menu opens at the right meal', days: 21, quickly: true, did: 'pass 14, pass 1, yes 7, pass 1, pass 0' },
  { project: 'shop', title: 'Remember the last search', days: 17, queue: 45, did: 'pass 5, pass 19, pass 2, yes 620, pass 7, pass 2, pass 1' },
  { project: 'gamerank', title: 'Faster pictures on old phones', days: 13, did: 'pass 9, pass 38, pass 4, yes 27, limit 3, pass 9, pass 3, pass 1' },
  { project: 'reff-menu', title: 'Mark dishes with nuts', days: 9, did: 'pass 5, pass 21, pass 2, yes 16, fail 8, pass 11, pass 2, yes 5, pass 6, pass 2, pass 1' },
  { project: 'shop', title: 'Gift wrapping as a choice', days: 6, did: 'pass 6, pass 25, pass 2, yes 38, pass 7, pass 2, pass 1' },
];

function past(store: Store, { project, title, days, quickly = false, queue, attempts, did }: Past, folder: string, setLimit: (most: number) => void): void {
  const { name, adviser, steps } = READY_MADE.build!;
  const place: Task['place'] = { kind: 'normal', folder };
  let at = now - days * DAY;
  if (queue) setLimit(0);
  const { id } = store.create({
    project, title, team: name, chat: chatOf(store.nextId()), target: 'main', decisions: [{ id: 'd1', text: title }], parts: [], place,
    loop: withMerge(quickly ? quick({ adviser, steps }) : attempts ? contested({ adviser, steps }) : { adviser, steps }), ...(attempts && { attempts: Array.from({ length: attempts }, () => ({ way: '', place })) }),
  }, at);
  setLimit(99);
  const record = (event: TaskEvent, task = id) => store.record(task, event, at);
  at += (queue ?? 0) * MINUTE;
  // The tasks that wait in the queue now came much later in this story, so it does not ask whose turn it is.
  if (store.task(id).state.kind === 'queued') record({ kind: 'let-in', place });
  const base = git(folder, 'rev-parse', 'main');
  store.setBase(id, base, at);
  const starts = (task = id): number => {
    const step = stepOf(store.task(task));
    record({ kind: 'started' }, task);
    const run = store.task(task).runs;
    if (isAgent(step)) record({ kind: 'launched', run, agent: { id: `p${task}-${run}`, chat: `p${task}-${run}` } }, task);
    else if (step.who === 'main') record({ kind: 'given', run }, task);
    return run;
  };
  // The other attempt only made its plan when you picked this one.
  if (attempts) starts(id + 1);
  for (const [what, minutes] of did.split(', ').map((one) => one.split(' ') as [string, string])) {
    const takes = Number(minutes) * MINUTE;
    if (what === 'yes' || what === 'again' || what === 'stop') {
      at += takes;
      record(what === 'yes' ? { kind: 'approved', parts: [], commit: base } : what === 'again' ? { kind: 'changes-requested', why: 'The text is too small' } : { kind: 'abandoned', why: 'Mail is enough' });
    } else if (what === 'ask') {
      starts();
      record({ kind: 'asked', question: 'Also for orders without an account?' });
      record({ kind: 'decided', text: 'Yes, for every order' }, (at += takes, id));
    } else {
      // After a question the same try goes on.
      const { state } = store.task(id);
      const run = state.kind === 'running' ? state.run : starts();
      at += takes;
      const said = { run, why: what === 'pass' ? 'As decided' : what === 'fail' ? 'One thing is missing' : 'Its terminal was closed', proof: [] };
      if (what === 'limit') {
        record({ kind: 'limit-hit', run, until: at + 2 * HOUR });
        at += 2 * HOUR;
      } else record(what === 'pass' ? { kind: 'passed', ...said, testedCommit: base } : { kind: what === 'fail' ? 'failed' : 'broke', ...said });
      // A program that failed gets its second try after a moment.
      if (what === 'broke') at += MINUTE;
    }
  }
  const { state } = store.task(id);
  if (state.kind !== 'done' && state.kind !== 'abandoned') throw new Error(`"${title}" is at ${store.task(id).step}, ${state.kind}`);
}

/** Makes three small Git projects and a home of lgtm with made-up work in every state. Later pictures and checks name the tasks by number, so new ones come at the end. */
export async function seed(demo: string) {
  const home = join(demo, 'home');
  const code = join(demo, 'code');
  const claude = join(demo, 'claude');
  write(claude, Object.fromEntries(Object.entries(AGENTS).map(([name, model]) => [`agents/${name}.md`, `---\nname: ${name}\ndescription: Made up for the demo\n${model ? `model: ${model}\n` : ''}---\n`])));
  addReadyMadeTeams(home);
  // The last step of Research has a model of its own.
  const research = readTeam(home, 'research');
  saveTeam(home, 'research', readTeamFiles(home).find(({ id }) => id === 'research')!.version, { ...research, steps: research.steps.map((step, i, { length }) => (i === length - 1 ? { ...step, model: 'opus' } : step)) });
  const folders = Object.fromEntries(PROJECTS.map((name) => [name, makeProject(name, home, code)]));
  const lists = createTestLists(home);
  const shoot = camera(join(demo, 'pictures'));
  let most = 99;
  const store = openStore(join(home, 'lgtm.db'), { limits: { agentsAtOnce: 99, openTasksPerProject: () => most }, secretsOf: () => [] });

  // Each task has its number at once, and what happens to it goes on beside the others.
  const running: (Promise<void> | void)[] = [];
  function place(root: string, id: number, from = 'main'): Task['place'] {
    const folder = `${root}.worktrees/task-${id}`;
    git(root, 'worktree', 'add', '-q', '-b', `lgtm/task-${id}`, folder, from);
    return { kind: 'copy', folder, branch: `lgtm/task-${id}`, address: `task-${id}.localhost`, firstPort: 4600 + id * 10 };
  }
  function task(one: NewTask, attempts?: Attempt[]): number {
    const { project, title, decisions, parts = [], team = 'build', quickly = false, rounds, swarm, ago, target, after = [], then } = one;
    const id = store.nextId();
    const root = folders[project]!;
    if (target) git(root, 'branch', target, 'main');
    const places = (attempts ?? [one]).map((_, i) => place(root, id + i, target));
    const { name, adviser, steps } = READY_MADE[team]!;
    store.create({
      project, title, after, team: name, chat: chatOf(id), target: target ?? 'main',
      decisions: decisions.map((text, i): Decision => (typeof text === 'string' ? { id: `d${i + 1}`, text } : { id: `d${i + 1}`, text: text[1], after: `d${text[0]}` })),
      parts: parts.map(([risk, name, more], i): Part => ({ id: `p${i + 1}`, name, risk, changesDatabase: false, ...more })),
      loop: withMerge(attempts ? contested({ adviser, steps }) : rounds ? looped({ adviser, steps }, rounds) : quickly ? quick({ adviser, steps }) : { adviser, steps }),
      place: places[0]!, ...(swarm && { mostAgents: swarm }), ...(attempts && { attempts: attempts.map(({ way }, i) => ({ way, place: places[i]! })) }),
    }, now - ago);
    places.forEach(({ folder }, i) => {
      const own = attempts?.[i];
      running.push((own?.then ?? then)(goOn({ store, lists, home, id: id + i, root, folder, shoot }, { ...one, ...own })));
    });
    return id;
  }

  // 1 to 3 have ended.
  task({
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
  task({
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
  task({
    project: 'reff-menu', title: 'Try a menu with tabs', ago: 74 * HOUR, team: 'design',
    decisions: ['Tabs for food and drinks'],
    then(go) {
      go.pass(5);
      go.record({ kind: 'abandoned', why: 'Tabs hide half of the menu' });
    },
  });

  // The others begin from a main that has the work of these.
  await Promise.all(running);

  // 4 and 5 are yours to check. Task 5 comes back after a change request.
  task({
    project: 'shop', title: 'Home page designs', team: 'design', ago: 95 * MINUTE,
    decisions: ['Three versions of the home page to choose from', 'Playing a game stays one click away'],
    parts: [['low', 'Home page look']],
    files: {
      'design/a.html': page({ gap: 20 }),
      'design/b.html': page({ background: '#15171c', ink: '#f3f4f6', card: '#23262e', accent: '#ffb454', gap: 12 }),
      'design/c.html': page({ background: '#3b2fff', ink: '#fff', card: '#5145ff', accent: '#fff', gap: 28, extra: 'h3{font-size:26px}' }),
    },
    tests: ['one click starts a game'],
    shows: [
      design(1, 'A: calm cards', 'design/a.html', 'White cards with more room between them, so one game stands out at a time.'),
      design(1, 'B: dark list', 'design/b.html', 'A dark page with amber buttons, and the cards stand closer.'),
      design(1, 'C: big and bold', 'design/c.html', 'Large names on blue. You see fewer games at once.'),
      test(2, 'one click starts a game'),
    ],
    async then(go) {
      go.pass(9);
      go.write();
      go.pass(31, 'Three versions, each in a file of its own', [{ text: 'The pages behind the home page keep their old look' }]);
      await go.check();
    },
  });
  task({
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
      'queue.html': page({ title: 'Queue', genre: 'under' }),
    },
    tests: ['changes the genre from the queue', 'keeps the old genre', 'tells the second moderator', 'reads the errors out'],
    shows: [test(1, 'changes the genre from the queue'), onSite(1, '/queue', 'Each game has a menu for its Genre, beside the name.'), test(2, 'keeps the old genre'), test(3, 'tells the second moderator'), test(4, 'reads the errors out')],
    async then(go) {
      go.plan(11, { review: 'haiku' });
      go.write();
      go.pass(55, 'All five decisions are built, tests first');
      await go.check(3);
      go.wait(15);
      go.askForChanges('Put the menu beside the name, not under it');
      go.write({ 'queue.html': page({ title: 'Queue', genre: 'beside' }) });
      go.pass(12, 'The menu stands beside the name', [{ part: 'p4', text: 'only the queue shows the raw name, the other lists still show nothing' }]);
      await go.check(3);
    },
  });

  // 6 stopped, 7 asks, 8 and 9 are at work, 9 in the third round of a loop, 10 asks for a permission, and 11 waits for 6.
  const stopped = task({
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
  task({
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
  task({
    project: 'shop', title: 'Search that forgives typing mistakes', ago: 26 * MINUTE,
    decisions: ['A search finds the game with one wrong letter', 'Results appear while you type'],
    parts: [['medium', 'Search'], ['low', 'Results while typing']],
    then(go) {
      go.plan(7, { review: 'sonnet' }, ['There is no step "tests"']);
      go.record({ kind: 'model-chosen', step: 'review', model: 'haiku' });
      go.terminalWorks();
    },
  });
  task({
    project: 'gamerank', title: 'Weekly mail to game makers', ago: 84 * MINUTE, target: 'newsletter', rounds: 5,
    decisions: ['One mail each Monday, with the place of each game', 'A maker can stop the mail with one click'],
    files: { 'src/mail.js': 'export const mail = (maker) => ({ to: maker.mail, text: `Your games: ${maker.places}` });\n' },
    tests: ['sends one mail each Monday', '!stops the mail with one click'], shows: [test(1, 'sends one mail each Monday'), test(2, 'stops the mail with one click')],
    async then(go) {
      go.pass(8);
      go.write();
      go.pass(31, 'The mail has a link that stops it', []);
      await go.check();
      go.write({ 'src/mail.js': 'export const mail = (maker) => ({ to: maker.mail, text: `Your games: ${maker.places}`, stop: `/stop/${maker.id}` });\n' });
      go.pass(26, 'The link now has the id of the maker', []);
      await go.check();
      go.wait(3);
      go.record({ kind: 'advised', ask: 1, text: 'Both rounds changed the link, but the page behind it asks for a sign-in first.\n\n1. Let the link carry a key of its own.\n2. Stop the mail without a sign-in when that key is right.' });
      go.agentWorks();
    },
  });
  task({
    project: 'shop', title: 'Pay with PromptPay', ago: 50 * MINUTE,
    decisions: ['A QR code for each order', 'The order is paid only when the bank says so'],
    parts: [['high', 'Payment'], ['low', 'QR code']],
    files: { 'src/pay.js': 'export const pay = (order) => qr(order);\n' },
    tests: ['makes a QR code', 'waits for the bank'], shows: [test(1, 'makes a QR code'), test(2, 'waits for the bank')],
    async then(go) {
      go.plan(9, { review: 'opus' });
      go.write();
      go.pass(22);
      await go.check();
      go.wait(4);
      go.yes(['p2']);
      go.yes(['p1']);
      go.agentWorks(true);
    },
  });
  task({
    project: 'gamerank', title: 'Show what the import skipped', ago: 90 * MINUTE, quickly: true,
    after: [{ task: stopped, why: 'reads the list of skipped scores that the import writes, with the reason for each score' }],
    decisions: ['A list of skipped scores, with the reason'],
    then: () => {},
  });

  // The smallest review, and a large one: 1 without proof, 2 to judge and 7 proven.
  task({
    project: 'reff-menu', title: 'Bigger prices on the menu', ago: 40 * MINUTE, quickly: true,
    decisions: ['The price is as large as the name of the dish'],
    files: { 'menu.html': page({ title: 'Menu', price: 19 }) },
    shows: [onSite(1, '/menu', 'The prices are larger. Look at the line above each button.')],
    async then(go) {
      go.write();
      go.pass(12);
      await go.check(1);
    },
  });
  const rules = ['A name has at most 40 letters', 'Two players can’t have the same name', 'A name with only spaces is refused', 'Old names stay in old results', 'The new name shows in every list', 'A change is possible once a week', 'Bad words are refused'];
  task({
    project: 'gamerank', title: 'Players choose their own name', ago: 70 * MINUTE,
    decisions: ['The name can be changed on the profile page', 'The profile page shows the old name for a week', ...rules, 'The mail to a player uses the new name'],
    parts: [['medium', 'Names'], ['low', 'Profile page']],
    files: { 'profile.html': page({ title: 'Your profile <button>Change name</button>' }), 'old-name.html': page({ title: 'Was: Maze Fan', background: '#15171c', ink: '#f3f4f6', card: '#23262e' }) },
    tests: rules,
    shows: [onSite(1, '/profile', 'A button to change the name stands beside the title.'), step(2, '1: The week after a change', 'old-name.html', 'The old name stands at the top of the page.'), ...rules.map((name, i) => test(i + 3, name))],
    async then(go) {
      go.pass(8);
      go.write();
      go.pass(40, 'All ten decisions are built');
      await go.check();
    },
  });

  // Everything that a page can tell about a change, each in its own decision.
  task({
    project: 'shop', title: 'Get ready for the sale', ago: 30 * MINUTE, quickly: true,
    decisions: [
      'A line at the top tells about the sale\nIt stands above the title on every page, and it goes away when the sale ends.\nIt is one line on a computer. On a phone it may take two, but the first game stays in sight without scrolling.\nNo button to close it.',
      'The cart shows how much you save', 'The names of the games stay as they are', 'The sale has a page of its own', 'Old orders keep their old price', 'The page about us is dark', 'The buttons are yellow during the sale',
    ],
    files: {
      'page.html': page({ banner: 'Sale: half the price until Sunday' }),
      'help.html': page({ title: 'Help' }).replace('Dream Maze 4', 'Dream Castle 4'),
      'sale.html': page({ title: 'Sale', accent: '#ffd23d' }),
      'orders.html': page({ title: 'Orders', price: 16 }),
      'about.html': page({ title: 'About', background: '#15171c', ink: '#f3f4f6', card: '#23262e' }),
      'games.html': page({ title: 'Games', accent: '#ffd23d' }),
    },
    shows: [
      onSite(1, '/', 'A blue line with the sale stands at the top.'),
      onSite(2, '/cart', 'What you save stands under the total.'),
      onSite(3, '/help', 'Nothing changed. This page only shows the names.'),
      onSite(4, '/sale', 'The page lists all games of the sale.'),
      onSite(5, '/orders', 'Each order shows the price you paid.'),
      onSite(6, '/about', 'The whole page is dark now.'),
      onSite(7, '/games'),
    ],
    tests: ['shows the price'], noBefore: { '/orders': `The site stopped while starting:\nError: connect ECONNREFUSED 127.0.0.1:5432\n${'    at the database, one more line that a program prints when it stops\n'.repeat(12)}` },
    async then(go) {
      go.write();
      go.pass(14, 'It follows the plan', []);
      await go.check(1);
    },
  });
  task({
    project: 'shop', title: 'Pay with a gift card', ago: 20 * MINUTE, quickly: true,
    decisions: ['You pay with a gift card in three steps', 'The cart and the list of games name the gift card'],
    files: {
      'flow/choose.html': page({ title: 'How do you want to pay?', gap: 12 }),
      'flow/code.html': page({ title: 'Type the code of your card', background: '#e9f5ff', accent: '#ffd23d' }),
      'flow/paid.html': page({ title: 'Paid. Have fun!', background: '#e6f7ea', accent: '#fff' }),
      'cart.html': page({ title: 'Cart, gift cards welcome' }),
      'games.html': page({ title: 'Games and gift cards' }),
    },
    shows: [
      step(1, '1: Choose the gift card', 'flow/choose.html', 'The gift card is one of the ways to pay.'),
      step(1, '2: Type the code', 'flow/code.html', 'You type the code, and a wrong code says so at once.'),
      step(1, '3: Paid', 'flow/paid.html', 'The page says that it is paid, and what is left on the card.'),
      onSite(2, '/cart', 'The title names gift cards.'), onSite(2, '/games', 'The title names gift cards.'),
    ],
    tests: ['shows the price'],
    async then(go) {
      go.write();
      go.pass(9);
      await go.check(1);
    },
  });

  // One with every kind of work on its parts, and one that came back to your terminal.
  task({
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
  task({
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

  // Its review passed, and found something that should not be merged like this.
  task({
    project: 'gamerank', title: 'Players can copy a link to their rank', ago: 45 * MINUTE,
    decisions: ['The link opens the list at the rank of the player', 'It works without an account'],
    tests: ['opens at the rank', 'needs no account'], shows: [test(1, 'opens at the rank'), test(2, 'needs no account')],
    files: { 'src/link.js': 'export const link = (player) => `/?player=${player.name}`;\n' },
    async then(go) {
      go.pass(6);
      go.write();
      go.pass(18, 'Each rank has a button that copies its link', []);
      await go.check();
      go.wait(9);
      go.yes([]);
      go.finds(7, [
        'src/link.js:1, a name with "&" or "#" in it makes a link to another player, because the name is not encoded',
        'src/link.js:1, two players with the same name get the same link, so the second one sees the rank of the first',
      ]);
    },
  });

  await Promise.all(running);

  // 19 to 22 are in the queue, because their projects have as many open tasks as their settings allow.
  most = 0;
  const queued = (project: string, title: string, ago: number, decisions: string[], after: Link[] = []) => {
    const { name, adviser, steps } = READY_MADE.build!;
    store.create({
      project, title, after, team: name, chat: chatOf(store.nextId()), parts: [], loop: withMerge({ adviser, steps }),
      decisions: decisions.map((text, i) => ({ id: `d${i + 1}`, text })), place: { kind: 'normal', folder: folders[project]! },
    }, now - ago);
  };
  queued('reff-menu', 'Daily specials at the top of the menu', 41 * MINUTE, ['The specials of today come first', 'Without specials the menu looks as before']);
  queued('reff-menu', 'Print the menu on one page', 33 * MINUTE, ['One page of A4, also with long names'], [{ task: 7, why: 'prints the prices that the sheet gives' }]);
  queued('reff-menu', 'Show which dishes are hot', 14 * MINUTE, ['One to three peppers beside the name']);
  queued('shop', 'Send a gift card by mail', 8 * MINUTE, ['The mail goes out on the day that you choose']);

  // 23 and 24 are two attempts of one contest, and both are ready.
  most = 99;
  task({
    project: 'gamerank', title: 'New games are easy to find', ago: 70 * MINUTE, decisions: ['New games stand above the ranking', 'A game counts as new for 14 days'], then() {},
  }, [
    {
      way: '',
      files: { 'page.html': page({ banner: 'New this week: Dream Maze 10' }), 'src/new.js': 'export const isNew = (game, now) => now - game.added < 14 * 86_400_000;\n' },
      tests: ['a game of 13 days is new', 'a game of 15 days is not new'],
      shows: [onSite(1, '/', 'One line above the ranking names the newest game.'), test(2, 'a game of 13 days is new'), test(2, 'a game of 15 days is not new')],
      async then(go) {
        go.pass(4, 'One line above the list, and nothing else changes');
        go.write();
        go.pass(11, 'The newest game stands above the ranking', [{ text: 'Only one new game shows, also when there are more' }]);
        await go.check();
      },
    },
    {
      way: '',
      files: {
        'page.html': page({ title: 'New games, then the top of this week', accent: '#ffd23d', gap: 20 }),
        'package.json': '{\n  "name": "gamerank",\n  "private": true,\n  "dependencies": {\n    "date-made-up": "^4.1.0"\n  }\n}\n',
        'src/new.js': "import { daysBetween } from 'date-made-up';\n\nexport const DAYS = 14;\nexport const isNew = (game, now) => daysBetween(game.added, now) < DAYS;\nexport const newest = (games, now) => games.filter((game) => isNew(game, now)).slice(0, 9);\n",
      },
      tests: ['a game of 13 days is new', 'shows nine new games at most'],
      shows: [onSite(1, '/', 'The new games have their own cards, and the ranking comes after them.'), test(2, 'a game of 13 days is new'), test(3, 'shows nine new games at most')],
      async then(go) {
        go.pass(7, 'A part of its own for new games');
        go.record({ kind: 'decided', text: 'At most nine new games show at once' });
        go.write();
        go.pass(23, 'New games have a part of their own, and the days are in one place', []);
        await go.check();
      },
    },
  ]);
  // 25 and 26 ended long ago, so the page Database has something to clean up.
  task({
    project: 'gamerank', title: 'Snow on the front page in winter', ago: 44 * DAY, quickly: true,
    decisions: ['Snow falls slowly over the first picture'],
    files: { 'page.html': page({ title: 'Top games this winter', accent: '#9fd8ff' }) },
    shows: [onSite(1, '/', 'The button is pale blue, and the title speaks of winter.')],
    async then(go) {
      go.write();
      go.pass(18, 'The page looks like winter');
      await go.check();
      go.record({ kind: 'abandoned', why: 'The snow made old phones slow' });
    },
  });
  task({
    project: 'gamerank', title: 'A dark page for the night', ago: 37 * DAY, quickly: true,
    decisions: ['The ranking has a dark page'],
    files: { 'page.html': page({ background: '#101014', ink: '#f2f2f2', card: '#1b1b22' }) },
    shows: [onSite(1, '/', 'The whole page is dark.')],
    async then(go) {
      go.write();
      go.pass(25, 'The page is dark');
      await go.check();
      go.record({ kind: 'abandoned', why: 'The brand wants one light page' });
    },
  });
  // 27 is the work of four agents at the same time.
  task({
    project: 'gamerank', title: 'Players can follow a game', ago: 38 * MINUTE, swarm: 4,
    decisions: ['A game has a button to follow it', 'A mail tells about news of the games you follow', 'Your profile lists the games you follow', 'The help explains it'],
    parts: [
      ['medium', 'The button on a game', { decisions: ['d1'] }], ['medium', 'The mail with the news', { decisions: ['d2'] }], ['low', 'The list in the profile', { decisions: ['d3'] }], ['low', 'The page in the help', { decisions: ['d4'] }],
    ],
    then(go) {
      go.pass(6, 'Four parts that hardly share a file');
      go.splits([{ parts: ['p1'], files: ['src/follow/'] }, { parts: ['p2'], files: ['src/mail/'] }, { parts: ['p3'], files: ['profile.html'] }, { parts: ['p4'], files: ['help.html'] }]);
      go.agentWorks();
      const own = go.mateWorks(2);
      go.mateWorks(3);
      go.begins(1);
      go.begins(3);
      go.wait(13);
      go.mateFinishes(2, own, 'The mail names each game with its news');
    },
  });
  await Promise.all(running);
  // From 28 on they ended before all the others that a page shows, so only the page Statistics has them.
  for (const one of PAST) past(store, one, folders[one.project]!, (limit) => (most = limit));
  // Git ignores this one, and only the copy has it, so the question about removing task 26 names it.
  write(join(folders.gamerank!, '.git/info'), { exclude: 'data/\n' });
  write(`${folders.gamerank}.worktrees/task-26`, { 'data/players.sqlite': 'made up '.repeat(512) });

  // What each chat used.
  const spans = store.tokens.open();
  for (const { id, task, chat, who, from } of spans) {
    const said = Array.from({ length: 12 }, (_, i) => ({
      message: `m${id}-${i}`, at: from, model: who === 'agent' && i > 8 ? RAN.haiku! : RAN.opus!,
      input: 40 + i, write5m: 2_100 * (1 + (task % 4)), write1h: who === 'you' ? 1_700 : 0, read: 61_000 * (i + 1), output: 900 + 310 * i,
    }));
    store.tokens.add(chat, `${chat}.jsonl`, { readTo: 1, said, odd: [], isCut: false });
  }
  for (const chat of new Set(spans.map((span) => span.chat))) store.tokens.looked(chat, { unread: false, settled: ({ to }) => to !== null });

  const failed = store.history(2).find(({ went }) => went === 'badly');
  store.close();
  if (!failed) throw new Error('Task 2 should have failed once');
  const db = new DatabaseSync(join(home, 'lgtm.db'));
  // Task 3 ran before lgtm counted tokens.
  db.exec('DELETE FROM token_spans WHERE task_id = 3 AND id > (SELECT min(id) FROM token_spans WHERE task_id = 3); UPDATE token_spans SET chat = NULL, settled = 1, missing = 1 WHERE task_id = 3');
  const lineId = db.prepare("SELECT id FROM history WHERE task_id = 2 AND went = 'badly' LIMIT 1").get()!.id as number;
  const add = db.prepare('INSERT INTO lessons (project, kind, text, cause, task_id, line_id, at) VALUES (?, ?, ?, ?, ?, ?, ?)');
  add.run('gamerank', 'avoid', 'Do not count rows before the list is filtered', 'The test counted 19 of 20 rows', 2, lineId, now - 40 * HOUR);
  add.run('shop', 'keep', 'Write the test for the price first, then the price', null, 1, lineId, now - 28 * HOUR);
  add.run('gamerank', 'avoid', 'Do not animate more than one picture at once', null, 25, null, now - 43 * DAY);
  db.exec("UPDATE lessons SET state = 'rejected' WHERE task_id = 25");
  // The adviser has read the tasks of the page Statistics.
  db.exec('INSERT INTO tasks_read (task_id, at) SELECT id, changed_at FROM tasks WHERE id > 27');
  // Tasks 5 and 6 needed rework, and the others did not.
  const give = db.prepare("INSERT INTO lessons_given (task_id, run, lesson_id, step, at) SELECT task_id, 1, ?, step, at FROM history WHERE task_id = ? AND kind = 'started' ORDER BY id LIMIT 1");
  for (const [lesson, id] of [[1, 5], [1, 6], [1, 13], [2, 8], [2, 10]] as const) give.run(lesson, id);
  db.close();
  return { home, code, claude };
}

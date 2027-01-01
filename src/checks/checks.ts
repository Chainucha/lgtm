import { once } from 'node:events';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { errorLinesOf } from '../core/error-lines.ts';
import { closestNames } from '../core/match.ts';
import { type Against, type CheckResult, type Difference, type Evidence, keptResult, type Shows, type ShowsResult } from '../core/proof.ts';
import type { TestList } from '../core/test-list.ts';
import { linksIn } from '../folders/copy.ts';
import { envVersionOf } from '../folders/merge.ts';
import { versionOf, versionsUpTo } from '../folders/snapshot.ts';
import type { Check } from '../store/files.ts';
import { beforeAndNow } from './before-and-now.ts';
import { findTests, readJunit, type TestResult } from './junit.ts';
import { takePictures } from './pictures.ts';
import { runCommand } from './run-command.ts';

const LAST_LINES = 40;
const LONGEST_END = 4_000;
/** When more tests fail, something common to all of them is broken. */
const MOST_NAMES = 200;

/** What it takes to open the site at two commits. `base` is where the task's own changes start, and is missing when nobody knows. */
export type SiteWork = { project: string; run: string; base?: string; commit: string; envFiles: 'leave' | 'copy' };

type Work = {
  run: number;
  folder: string;
  checks: Check[];
  site?: SiteWork;
  /** Only for Test together: what you said yes to, and the folder with its logs. */
  approved?: { evidence: Evidence; folder: string };
  /** What lgtm showed when the user last answered, and the folder with its pictures. */
  lastTry?: { folder: string; shows: ShowsResult[] };
  shows: Shows[];
  /** Where the logs and pictures go. */
  proofFolder: string;
  /** Removes secrets from everything that is kept. */
  clean: (text: string) => string;
  signal: AbortSignal;
  /** Gets the names of the tests when everything passed, so that a later task can tell which ones are gone. */
  keepTests?: (version: string, list: TestList) => void;
};

const fileName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '-');
const logName = (check: Check, i: number) => `${i + 1}-${fileName(check.name)}.log`;

/** The earlier result of a check that doesn't have to run again. Its log comes along, so without the log it runs. */
function keep(check: Check, i: number, now: Pick<Evidence, 'version' | 'envVersion'>, { approved, proofFolder }: Work): CheckResult | null {
  const result = keptResult(check, approved?.evidence ?? null, now);
  const from = result && join(approved!.folder, result.log);
  if (!from || !existsSync(from)) return null;
  const log = logName(check, i);
  copyFileSync(from, join(proofFolder, log));
  return { ...result!, log };
}

async function runOne(check: Check, i: number, { folder, proofFolder, clean, signal }: Work): Promise<{ result: CheckResult; tests: TestResult[] }> {
  const temp = mkdtempSync(join(tmpdir(), 'lgtm-results-'));
  const list = join(temp, 'results.xml');
  try {
    const { ok, output, seconds } = await runCommand(check.run.replaceAll('{results}', `"${list}"`), folder, { minutes: check.minutes, signal });
    const tests = existsSync(list) ? readJunit(readFileSync(list, 'utf8')) : [];
    const text = clean(output);
    const log = logName(check, i);
    writeFileSync(join(proofFolder, log), text);
    const failed = tests.filter(({ result }) => result === 'failed').map(({ name }) => clean(name));
    const count = (result: TestResult['result']) => tests.filter((test) => test.result === result).length;
    return {
      tests,
      result: {
        name: check.name, command: check.run, ok, seconds, log,
        end: text.trim().split(/\r?\n/).slice(-LAST_LINES).join('\n').slice(-LONGEST_END),
        ...(tests.length && { tests: { passed: count('passed'), failed: count('failed'), ...(failed.length && { names: failed.slice(0, MOST_NAMES) }) } }),
        // From the whole output, because its end can be the same while there are fewer errors.
        ...(!ok && !failed.length && { errors: errorLinesOf(text) }),
      },
    };
  } finally {
    // The command of the project knows this folder, so it can have left a link here.
    if (existsSync(temp)) for (const link of await linksIn(temp)) unlinkSync(link);
    rmSync(temp, { recursive: true, force: true });
  }
}

function lookUp(shows: Shows, tests: TestResult[], clean: Work['clean']): ShowsResult {
  const found = findTests(tests, shows.what);
  if (found.some(({ result }) => result === 'failed')) return { ...shows, result: 'failed', note: 'This test failed', pictures: [] };
  if (found.length && found.every(({ result }) => result === 'passed')) return { ...shows, result: 'passed', note: '', pictures: [] };
  if (found.length || !tests.length) return { ...shows, result: 'missing', note: found.length ? 'This test was skipped' : 'No test with this name ran', pictures: [] };
  const close = closestNames(shows.what, tests.map(({ name }) => name)).map((name) => `"${clean(name)}"`);
  const note = `No test with this name ran. ${close.length ? `The closest ${close.length === 1 ? 'name is' : 'names are'} ${close.join(', ')}` : 'No other name comes close'}`;
  return { ...shows, result: 'missing', misnamed: true, note, pictures: [] };
}

/** The address of a file in the task's folder, or null when it is not there. A link out of the folder counts as not there. */
function fileAddress(folder: string, file: string): string | null {
  const path = join(folder, file);
  if (!existsSync(path)) return null;
  const real = realpathSync(path);
  const inside = relative(realpathSync(folder), real);
  return inside.startsWith('..') || /^[a-z]:/i.test(inside) ? null : pathToFileURL(real).href;
}

const isOnSite = ({ kind, what }: Shows) => kind !== 'test' && what.startsWith('/');
const widthOf = (file: string) => (file.includes('phone') ? 'phone' : 'desktop');
const dotsOf = (file: string) => (file.endsWith('-2x.png') ? 2 : 1);

/**
 * Null when nobody can say what is different, for example because one page is too tall for a sharp picture.
 * It has a thread of its own, because a tall page takes seconds and the server would answer nothing meanwhile.
 */
async function compareFiles(folder: string, older: string, now: string, signal: AbortSignal): Promise<Difference | null> {
  if (dotsOf(older) !== dotsOf(now)) return null;
  const worker = new Worker(new URL('./compare-worker.ts', import.meta.url), { workerData: { older: join(folder, older), now: join(folder, now), dots: { before: dotsOf(older), now: dotsOf(now) } } });
  try {
    const [difference] = (await once(worker, 'message', { signal })) as [Difference];
    return difference;
  } catch {
    signal.throwIfAborted();
    return null;
  } finally {
    await worker.terminate();
  }
}

async function against(label: Against['label'], older: string[], now: string[], note: string, { proofFolder, signal }: Work): Promise<Against> {
  const pictures = now.map((file) => older.find((other) => widthOf(other) === widthOf(file)) ?? null);
  const differences: Against['differences'] = [];
  for (const [i, file] of pictures.entries()) {
    differences.push(file === null ? null : await compareFiles(proofFolder, file, now[i]!, signal));
  }
  return { label, pictures, differences, note };
}

/** The pictures of that try stay with it, so this one gets its own. */
function keepLastTry(shows: Shows, { lastTry, proofFolder }: Work): string[] {
  const last = lastTry?.shows.find(({ kind, what }) => kind === shows.kind && what === shows.what);
  return (last?.pictures ?? []).flatMap((file) => {
    const from = join(lastTry!.folder, file);
    if (!existsSync(from)) return [];
    copyFileSync(from, join(proofFolder, `last-${file}`));
    return [`last-${file}`];
  });
}

/** Opens pages of the site in a clean copy of the project, as they were and as they are now. */
async function lookAtSite(items: Shows[], version: string, work: Work): Promise<ShowsResult[]> {
  const { site, folder, proofFolder, clean, signal } = work;
  if (!items.length) return [];
  if (!site) return items.map((item) => ({ ...item, result: 'missing', note: 'The project file has no site, so lgtm could not open the page', pictures: [] }));
  const { project, run, base, commit, envFiles } = site;
  const [committed] = await versionsUpTo(folder, commit, 1);
  const isBefore = base !== undefined && items.some(({ kind }) => kind === 'page');
  const seen = await beforeAndNow({ project, run, base: isBefore ? base : null, now: commit, paths: items.map(({ what }) => what), proofFolder, envFiles, signal });
  const all: ShowsResult[] = [];
  for (const item of items) {
    const { before, now } = seen.find(({ path }) => path === item.what)!;
    const notes = [clean(now.note), now.ok && committed !== version && 'Some files are in no commit, so this picture leaves them out'].filter(Boolean);
    const shown: ShowsResult = { ...item, result: now.ok ? 'passed' : 'failed', note: notes.join('. '), pictures: now.files, ...(now.cutOff && { cutOff: true }) };
    if (item.kind === 'page' && now.files.length) {
      const last = keepLastTry(item, work);
      shown.against = [
        ...(before ? [await against('Before', before.pictures, now.files, clean(before.note), work)] : []),
        ...(last.length ? [await against('Last try', last, now.files, '', work)] : []),
      ];
    }
    all.push(shown);
  }
  return all;
}

/** Takes the pictures of files in the task's folder, and of pages that run on this computer already. */
async function lookAtFiles(items: Shows[], { folder, proofFolder, clean, signal }: Work): Promise<ShowsResult[]> {
  if (!items.length) return [];
  const addressOf = ({ what }: Shows) => (what.startsWith('http') ? what : fileAddress(folder, what));
  const addresses = [...new Set(items.flatMap((item) => addressOf(item) ?? []))];
  try {
    const pictures = addresses.length ? await takePictures(addresses, items[0]!.kind, proofFolder, signal) : [];
    return items.map((item) => {
      const address = addressOf(item);
      if (!address) return { ...item, result: 'missing', note: 'This file is not in the task’s folder', pictures: [] };
      const { ok, note, files } = pictures[addresses.indexOf(address)]!;
      return { ...item, result: ok ? 'passed' : 'failed', note: clean(note), pictures: files };
    });
  } catch (error) {
    signal.throwIfAborted();
    return items.map((item) => ({ ...item, result: 'failed', note: clean((error as Error).message), pictures: [] }));
  }
}

/** Runs what the project file lists, one after the other, and looks up what the worker pointed at. */
export async function runChecks(work: Work): Promise<Evidence> {
  mkdirSync(work.proofFolder, { recursive: true });
  const version = await versionOf(work.folder);
  const envVersion = await envVersionOf(work.folder);
  const content = { version, ...(envVersion && { envVersion }) };
  const checks: CheckResult[] = [];
  const tests: TestResult[] = [];
  for (const [i, check] of work.checks.entries()) {
    const kept = keep(check, i, content, work);
    if (kept) {
      checks.push(kept);
      continue;
    }
    const one = await runOne(check, i, work);
    checks.push(one.result);
    tests.push(...one.tests);
  }
  const files = work.shows.filter((item) => item.kind !== 'test' && !isOnSite(item));
  const onSite = await lookAtSite(work.shows.filter(isOnSite), version, work);
  const steps = await lookAtFiles(files.filter(({ kind }) => kind === 'step'), work);
  const designs = await lookAtFiles(files.filter(({ kind }) => kind === 'design'), work);
  const shows = work.shows.map((item) => (item.kind === 'test' ? lookUp(item, tests, work.clean) : (isOnSite(item) ? onSite : item.kind === 'step' ? steps : designs).shift()!));
  const steady = version === (await versionOf(work.folder));
  // A check that was kept names no tests, and a list without them would call them gone.
  if (steady && tests.length && checks.every(({ ok, kept }) => ok && !kept)) {
    const named = (skipped: boolean) => tests.filter(({ result }) => (result === 'skipped') === skipped).map(({ name }) => work.clean(name));
    work.keepTests?.(version, { ran: named(false), skipped: named(true) });
  }
  // Git ignores .env files, so a change of one is not in `version`.
  const sameEnv = envVersion !== null && envVersion === (await envVersionOf(work.folder));
  return { run: work.run, at: Date.now(), version, ...(sameEnv && { envVersion }), steady, checks, shows };
}

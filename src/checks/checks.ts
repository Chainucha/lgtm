import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { closestNames } from '../core/match.ts';
import type { CheckResult, Evidence, Shows, ShowsResult } from '../core/proof.ts';
import type { TestList } from '../core/test-list.ts';
import { versionOf } from '../folders/snapshot.ts';
import type { Check, Site } from '../store/files.ts';
import { findTests, readJunit, type TestResult } from './junit.ts';
import { takePictures, withSite } from './pictures.ts';
import { runCommand } from './run-command.ts';

const LAST_LINES = 40;
const LONGEST_END = 4_000;

type Work = {
  run: number;
  folder: string;
  checks: Check[];
  site?: Site;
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

async function runOne(check: Check, i: number, { folder, proofFolder, clean, signal }: Work): Promise<{ result: CheckResult; tests: TestResult[] }> {
  const temp = mkdtempSync(join(tmpdir(), 'lgtm-results-'));
  const list = join(temp, 'results.xml');
  try {
    const { ok, output, seconds } = await runCommand(check.run.replaceAll('{results}', `"${list}"`), folder, { minutes: check.minutes, signal });
    const tests = existsSync(list) ? readJunit(readFileSync(list, 'utf8')) : [];
    const text = clean(output);
    const log = `${i + 1}-${fileName(check.name)}.log`;
    writeFileSync(join(proofFolder, log), text);
    const count = (result: TestResult['result']) => tests.filter((test) => test.result === result).length;
    return {
      tests,
      result: {
        name: check.name, command: check.run, ok, seconds, log,
        end: text.trim().split(/\r?\n/).slice(-LAST_LINES).join('\n').slice(-LONGEST_END),
        ...(tests.length && { tests: { passed: count('passed'), failed: count('failed') } }),
      },
    };
  } finally {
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

/** Takes the pictures of all pages, or of all designs. The site runs only when one of them needs it. */
async function lookAt(items: Shows[], { site, folder, proofFolder, clean, signal }: Work): Promise<ShowsResult[]> {
  if (!items.length) return [];
  const addressOf = ({ what }: Shows) => (what.startsWith('/') ? site && new URL(what, site.address).href : what.startsWith('http') ? what : fileAddress(folder, what));
  const addresses = [...new Set(items.flatMap((item) => addressOf(item) ?? []))];
  const take = () => takePictures(addresses, items[0]!.kind, proofFolder, signal);
  const needsSite = site && items.some(({ what }) => what.startsWith('/'));
  try {
    const pictures = addresses.length ? await (needsSite ? withSite({ ...site, folder, signal }, take) : take()) : [];
    return items.map((item) => {
      const address = addressOf(item);
      if (!address) {
        const note = item.what.startsWith('/') ? 'The project file has no site, so lgtm could not open the page' : 'This file is not in the task’s folder';
        return { ...item, result: 'missing', note, pictures: [] };
      }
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
  const checks: CheckResult[] = [];
  const tests: TestResult[] = [];
  for (const [i, check] of work.checks.entries()) {
    const one = await runOne(check, i, work);
    checks.push(one.result);
    tests.push(...one.tests);
  }
  const pages = await lookAt(work.shows.filter(({ kind }) => kind === 'page'), work);
  const designs = await lookAt(work.shows.filter(({ kind }) => kind === 'design'), work);
  const shows = work.shows.map((item) => (item.kind === 'test' ? lookUp(item, tests, work.clean) : (item.kind === 'page' ? pages : designs).shift()!));
  const steady = version === (await versionOf(work.folder));
  if (steady && tests.length && checks.every(({ ok }) => ok)) {
    const named = (skipped: boolean) => tests.filter(({ result }) => (result === 'skipped') === skipped).map(({ name }) => work.clean(name));
    work.keepTests?.(version, { ran: named(false), skipped: named(true) });
  }
  return { run: work.run, at: Date.now(), version, steady, checks, shows };
}

import type { Decision } from './task.ts';

/** What the worker says is different now, and where to look. It is a claim and never proof. */
export type Says = { changed: boolean; text: string };

/**
 * What the worker says will show a decision. It is only a pointer. lgtm runs it and looks at the result itself.
 * A `page` is compared with how it was. A `step` is one moment of a flow. A `design` is one of several versions to choose from. `name` tells steps and designs apart.
 * Every picture needs `says`. Older evidence has none.
 */
export type Shows = { decision: string; kind: 'test' | 'page' | 'step' | 'design'; what: string; name?: string; says?: Says };

/** An area of a picture, in the pixels of the page and not in the dots of the file. */
export type Box = { x: number; y: number; width: number; height: number };

/**
 * What is different between two pictures of the same page. The boxes stand on the newer one.
 * `moved` means that content went up or down, and the boxes are what changed besides that. `most` has no boxes, because they would cover the page.
 */
export type Difference = { kind: 'same' } | { kind: 'areas' | 'moved'; boxes: Box[] } | { kind: 'most' };

/**
 * An older look of the same page. `pictures` and `differences` stand in the order of the pictures they are compared with.
 * A difference is null when one of the two pictures is missing. `note` says why there is no picture.
 */
export type Against = { label: 'Before' | 'Last try'; pictures: (string | null)[]; differences: (Difference | null)[]; note: string };

export type CheckResult = { name: string; command: string; ok: boolean; seconds: number; log: string; end: string; isNew?: boolean; tests?: { passed: number; failed: number } };
/**
 * `misnamed` means the checks listed their tests and none has this name, so the worker can correct it.
 * `cutOff` means that a part of the page scrolls on its own, so a picture does not show all of it.
 */
export type ShowsResult = Shows & { result: 'passed' | 'failed' | 'missing'; note: string; pictures: string[]; misnamed?: true; against?: Against[]; cutOff?: true };

/**
 * What lgtm saw. `version` names the exact content of the folder, so a later change makes the proof out of date.
 * `commit` is the newest commit in the folder then, and `base` is where the task's own changes began then. Older evidence has neither.
 */
export type Evidence = { run: number; at: number; version: string; steady: boolean; checks: CheckResult[]; shows: ShowsResult[]; commit?: string; base?: string };

export type Verdict = 'proven' | 'check failed' | 'yours to judge' | 'claim only';
export type Judged = { decision: Decision; verdict: Verdict; outOfDate: boolean; shows: ShowsResult[] };

function verdictOf(shows: ShowsResult[]): Verdict {
  if (shows.some(({ result }) => result === 'failed')) return 'check failed';
  const found = shows.filter(({ result }) => result === 'passed');
  if (found.some(({ kind }) => kind !== 'test')) return 'yours to judge';
  // One missing pointer means that part of the decision was never shown.
  return found.length > 0 && found.length === shows.length ? 'proven' : 'claim only';
}

export function judge(decisions: Decision[], evidence: Evidence | null, versionNow: string): Judged[] {
  const outOfDate = evidence !== null && (!evidence.steady || evidence.version !== versionNow);
  return decisions.map((decision) => {
    const shows = evidence?.shows.filter((item) => item.decision === decision.id) ?? [];
    return { decision, verdict: verdictOf(shows), outOfDate: outOfDate && shows.length > 0, shows };
  });
}

/** Why the checks send the task back, or null when it can go to the person. A decision without proof does not send it back. */
export function whatFailed({ checks, shows }: Evidence): string | null {
  const failed = [
    ...checks.filter(({ ok }) => !ok).map(({ name }) => name),
    ...shows.filter(({ kind, result }) => kind !== 'test' && result === 'failed').map(({ kind, what }) => `${kind} ${what}`),
  ];
  return failed.length ? `Failed: ${failed.join(', ')}` : null;
}

const SHOWS = /^\s*(\d+)\s*\|\s*(test|page|design)\s*\|\s*(.+?)\s*$/i;
const PATH = /^\/(?!\/)/;
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1|[\w.-]+\.localhost)(:\d+)?(\/|$)/i;
const FILE = /\.(html?|png|jpe?g|webp)$/i;

/** Reads "2 | test | name of the test" or "2 | design | name | where". The number is the decision's place in the list. */
export function readShows(input: string, decisions: Decision[]): Shows | null {
  const found = SHOWS.exec(input);
  const decision = found && decisions[Number(found[1]) - 1];
  if (!found || !decision) return null;
  const kind = found[2]!.toLowerCase() as Shows['kind'];
  const what = found[3]!;
  if (kind === 'page' && !PATH.test(what)) return null;
  if (kind === 'design') {
    const [, name, where] = /^(.+?)\s*\|\s*(.+)$/.exec(what) ?? [];
    if (!name || !where || !(PATH.test(where) || LOCAL.test(where) || (FILE.test(where) && !where.includes(':')))) return null;
    return { decision: decision.id, kind, what: where, name };
  }
  return { decision: decision.id, kind, what };
}

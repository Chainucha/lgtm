import type { Decision } from './task.ts';

/** What the worker says will show a decision. It is only a pointer. lgtm runs it and looks at the result itself. */
export type Shows = { decision: string; kind: 'test' | 'page'; what: string };

export type CheckResult = { name: string; command: string; ok: boolean; seconds: number; log: string; end: string; isNew?: boolean; tests?: { passed: number; failed: number } };
export type ShowsResult = Shows & { result: 'passed' | 'failed' | 'missing'; note: string; pictures: string[] };

/** What lgtm saw. `version` names the exact content of the folder, so a later change makes the proof out of date. */
export type Evidence = { run: number; at: number; version: string; steady: boolean; checks: CheckResult[]; shows: ShowsResult[] };

export type Verdict = 'proven' | 'check failed' | 'yours to judge' | 'claim only';
export type Judged = { decision: Decision; verdict: Verdict; outOfDate: boolean; shows: ShowsResult[] };

function verdictOf(shows: ShowsResult[]): Verdict {
  if (shows.some(({ result }) => result === 'failed')) return 'check failed';
  const found = shows.filter(({ result }) => result === 'passed');
  if (found.some(({ kind }) => kind === 'page')) return 'yours to judge';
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
    ...shows.filter(({ kind, result }) => kind === 'page' && result === 'failed').map(({ what }) => `page ${what}`),
  ];
  return failed.length ? `Failed: ${failed.join(', ')}` : null;
}

const SHOWS = /^\s*(\d+)\s*\|\s*(test|page)\s*\|\s*(.+?)\s*$/i;

/** Reads "2 | test | name of the test". The number is the decision's place in the list. */
export function readShows(input: string, decisions: Decision[]): Shows | null {
  const found = SHOWS.exec(input);
  const decision = found && decisions[Number(found[1]) - 1];
  if (!found || !decision) return null;
  const kind = found[2]!.toLowerCase() as Shows['kind'];
  const what = found[3]!;
  if (kind === 'page' && !/^\/(?!\/)/.test(what)) return null;
  return { decision: decision.id, kind, what };
}

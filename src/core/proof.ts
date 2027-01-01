import type { ErrorLines } from './error-lines.ts';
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
 * `faint` means that the pictures are not identical, but nothing in them is more than what a browser draws differently by itself.
 * `moved` means that content went up or down, and the boxes are what changed besides that. `most` has no boxes, because they would cover the page.
 */
export type Difference = { kind: 'same'; faint?: true } | { kind: 'areas' | 'moved'; boxes: Box[] } | { kind: 'most' };

/**
 * An older look of the same page. `pictures` and `differences` stand in the order of the pictures they are compared with.
 * A difference is null when one of the two pictures is missing. `note` says why there is no picture.
 */
export type Against = { label: 'Before' | 'Last try'; pictures: (string | null)[]; differences: (Difference | null)[]; note: string };

/**
 * `kept` means that lgtm did not run the check this time. The rest is the result of an earlier run, at `at`.
 * `names` are those of the tests that failed. Older evidence has only their number. `errors` is there when the check failed and names no test.
 */
export type CheckResult = { name: string; command: string; ok: boolean; seconds: number; log: string; end: string; isNew?: boolean; tests?: { passed: number; failed: number; names?: string[] }; errors?: ErrorLines; kept?: { at: number } };
/**
 * `misnamed` means the checks listed their tests and none has this name, so the worker can correct it.
 * `cutOff` means that a part of the page scrolls on its own, so a picture does not show all of it.
 */
export type ShowsResult = Shows & { result: 'passed' | 'failed' | 'missing'; note: string; pictures: string[]; misnamed?: true; against?: Against[]; cutOff?: true };

/**
 * What lgtm saw. `version` names the exact content of the folder, so a later change makes the proof out of date.
 * Git ignores .env files, so `envVersion` stands for those. It is missing when they changed meanwhile or can't be read.
 * `commit` is the newest commit in the folder then, and `base` is where the task's own changes began then. Older evidence has none of the three.
 */
export type Evidence = { run: number; at: number; version: string; envVersion?: string; steady: boolean; checks: CheckResult[]; shows: ShowsResult[]; commit?: string; base?: string };

/**
 * The result that counts for a `once` check instead of a new run, or null when it must run. Any doubt means null.
 * `evidence` is what the Check step saw of the work you said yes to, and `now` is the folder where the check would run.
 */
export function keptResult(check: { name: string; run: string; once?: boolean | undefined }, evidence: Evidence | null, now: Pick<Evidence, 'version' | 'envVersion'>): CheckResult | null {
  if (!check.once || !evidence?.steady || evidence.version !== now.version) return null;
  if (evidence.envVersion === undefined || evidence.envVersion !== now.envVersion) return null;
  const before = evidence.checks.filter(({ command }) => command === check.run);
  if (!before.length || !before.every(({ ok }) => ok)) return null;
  const { isNew: _, ...result } = before[0]!;
  return { ...result, name: check.name, kept: { at: evidence.at } };
}

/** What you saw when you last answered. A try that you never saw is nothing to compare with. */
export function lastSeen(all: Evidence[], history: { kind: string | null; at: number }[]): Evidence | null {
  const answer = history.findLast(({ kind }) => kind === 'approved' || kind === 'changes-requested');
  return (answer && all.findLast(({ at }) => at <= answer.at)) ?? null;
}

export type Verdict = 'proven' | 'check failed' | 'yours to judge' | 'claim only';
export type Judged = { decision: Decision; verdict: Verdict; outOfDate: boolean; shows: ShowsResult[] };

function verdictOf({ mine }: Decision, shows: ShowsResult[]): Verdict {
  if (shows.some(({ result }) => result === 'failed')) return 'check failed';
  if (mine) return 'yours to judge';
  const found = shows.filter(({ result }) => result === 'passed');
  if (found.some(({ kind }) => kind !== 'test')) return 'yours to judge';
  // One missing pointer means that part of the decision was never shown.
  return found.length > 0 && found.length === shows.length ? 'proven' : 'claim only';
}

export function judge(decisions: Decision[], evidence: Evidence | null, versionNow: string): Judged[] {
  const outOfDate = evidence !== null && (!evidence.steady || evidence.version !== versionNow);
  return decisions.map((decision) => {
    const shows = evidence?.shows.filter((item) => item.decision === decision.id) ?? [];
    return { decision, verdict: verdictOf(decision, shows), outOfDate: outOfDate && shows.length > 0, shows };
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

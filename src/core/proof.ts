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

/** What an agent found about a decision that it judges. `says` is what shows it, what is missing, or why it can't tell. */
export type Ruling = { decision: string; verdict: 'met' | 'not met' | 'cannot tell'; says: string };
/** All that one agent found. It holds only for the files it saw, and `version` names those. */
export type Judgement = { run: number; at: number; version: string; rulings: Ruling[] };

/** An agent gives the last four, and lgtm the others. */
export type Verdict = 'proven' | 'check failed' | 'yours to judge' | 'claim only' | Ruling['verdict'] | 'not judged';
export type Judged = { decision: Decision; verdict: Verdict; outOfDate: boolean; shows: ShowsResult[]; ruling?: Ruling };
/** Nothing that lgtm can trust says that the decision is carried out. */
export const isUnproven = (verdict: Verdict) => verdict !== 'proven' && verdict !== 'yours to judge' && verdict !== 'met';

function verdictOf({ mine, judge }: Decision, shows: ShowsResult[], ruling: Ruling | undefined): Verdict {
  if (shows.some(({ result }) => result === 'failed')) return 'check failed';
  if (judge) return ruling?.verdict ?? 'not judged';
  if (mine) return 'yours to judge';
  const found = shows.filter(({ result }) => result === 'passed');
  if (found.some(({ kind }) => kind !== 'test')) return 'yours to judge';
  // One missing pointer means that part of the decision was never shown.
  return found.length > 0 && found.length === shows.length ? 'proven' : 'claim only';
}

export function judge(decisions: Decision[], evidence: Evidence | null, versionNow: string, judgement?: Judgement): Judged[] {
  const isOld = evidence !== null && (!evidence.steady || evidence.version !== versionNow);
  return decisions.map((decision) => {
    const shows = evidence?.shows.filter((item) => item.decision === decision.id) ?? [];
    const ruling = decision.judge ? judgement?.rulings.find((one) => one.decision === decision.id) : undefined;
    const outOfDate = (isOld && shows.length > 0) || (!!ruling && judgement!.version !== versionNow);
    return { decision, verdict: verdictOf(decision, shows, ruling), outOfDate, shows, ...(ruling && { ruling }) };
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

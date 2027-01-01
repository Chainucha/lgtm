import type { ContestReview, Review, TaskLine } from '../api.ts';
import type { Judged } from '../review/Proof.tsx';
import { yesesOf } from '../review/stops.ts';

export type Attempt = ContestReview['attempts'][number];

/** One decision beside the others. `of` has a place for every attempt, and null where an attempt doesn't have it. */
export type DecisionRow = { text: string; of: (Judged | null)[] };

/**
 * What you decided for all of them stands side by side, because there the attempts can differ.
 * What only one of them has stands under it, in the order of the attempts.
 */
export function decisionRows(attempts: Pick<Attempt, 'decisions'>[]): { shared: DecisionRow[]; own: Judged[][] } {
  const of = (text: string) => attempts.map(({ decisions }) => decisions.find(({ decision }) => decision.text === text) ?? null);
  const texts = [...new Set(attempts.flatMap(({ decisions }) => decisions.map(({ decision }) => decision.text)))];
  const rows = texts.map((text) => ({ text, of: of(text) }));
  const isShared = ({ of: all }: DecisionRow) => all.filter(Boolean).length > 1;
  const alone = new Set(rows.filter((row) => !isShared(row)).map(({ text }) => text));
  return { shared: rows.filter(isShared), own: attempts.map(({ decisions }) => decisions.filter(({ decision }) => alone.has(decision.text))) };
}

/** Why only one attempt is left. You gave no yes to one that went on because the others ended. */
export function heirWords({ contest, open }: Pick<TaskLine, 'contest' | 'open'>): string {
  const { letter, picked } = contest!;
  return picked ? `You picked attempt ${letter}` : `Attempt ${letter} ${open ? 'goes' : 'went'} on alone`;
}

/** Where projects write down what they need from others. */
const MANIFEST = /(^|\/)(package\.json|pyproject\.toml|requirements[^/]*\.txt|Pipfile|go\.mod|Cargo\.toml|Gemfile|composer\.json|pom\.xml|build\.gradle(\.kts)?|[^/]+\.csproj)$/;
const MOST_LINES = 8;
/** The lines that an attempt added to such a file. lgtm does not know which of them is a dependency, so the page shows them as they are. */
export const manifestLines = (files: Review['files']): { path: string; lines: string[] }[] =>
  files.filter(({ path }) => MANIFEST.test(path)).map(({ path, patch }) => ({ path, lines: patch.split('\n').filter((line) => /^\+(?!\+\+ )/.test(line)).map((line) => line.slice(1).trim()).filter(Boolean).slice(0, MOST_LINES) }));

/** What changes the database, as far as the plan or the rules of the project say so. */
export const databaseIn = (review: Pick<Review, 'parts' | 'found'>): string[] => [...new Set(yesesOf(review).filter(({ changesDatabase }) => changesDatabase).map(({ name }) => name))];

/** All that still needs a yes. Each risky one needs a look of its own first. */
export function yesesLeft(review: Pick<Review, 'parts' | 'found'>) {
  const open = yesesOf(review).filter(({ approved }) => !approved);
  return { all: open.map(({ id }) => id), risky: open.filter(({ risk }) => risk === 'high') };
}

/** What the button of a pick sends. One request has every yes, so that nothing is approved when the pick is refused. `looked` has the risky parts that you ticked. */
export const pickRequest = (attempt: Attempt, looked: string[]) => ({
  path: `/api/tasks/${attempt.id}/approve`,
  body: { parts: yesesLeft(attempt).all, looked, version: attempt.version, commit: attempt.commit, goesAlong: attempt.goesAlong },
});

/** Every model that used tokens for it. Before that, the ones it gets. */
export const modelsOf = ({ tokens, models }: Pick<Review, 'tokens' | 'models'>): string[] =>
  [...new Set(tokens?.rows.length ? tokens.rows.map(({ model }) => model) : models.flatMap(({ yours, auto }) => yours ?? ('name' in auto ? auto.name : [])))];

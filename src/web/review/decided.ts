import { type Branch, inOrder, treeOf } from '../../core/decisions.ts';
import type { Review } from '../api.ts';
import type { Tree } from '../shell/blocks.ts';
import { byNeed, isProven } from '../words.ts';

export type Decided = Branch<Review['decisions'][number]>;

/** A list is only as deep as what you decided. `isTree` is false while no decision follows from another, and then nothing hints at one. */
export type Decisions = { tops: Decided[]; all: Decided[]; isTree: boolean; folds: Decided[] };

/** With fewer decisions than this, everything stays in sight. */
const FOLD_ABOVE = 8;

const allProven = (branch: Decided): boolean => isProven(branch.item) && branch.answers.every(allProven);
export const sizeOf = ({ answers }: Decided): number => answers.reduce((sum, one) => sum + 1 + sizeOf(one), 0);
/** Where a whole branch is proven, its answers can wait. One that lacks proof never folds away, and a single answer takes no more room than the button. */
const foldsIn = (branches: Decided[]): Decided[] =>
  branches.flatMap((branch) => (sizeOf(branch) < 2 ? [] : allProven(branch) ? [branch] : foldsIn(branch.answers)));

/** A tree keeps the order of asking, because sorting by need would tear it apart. */
export function readDecisions(decisions: Review['decisions']): Decisions {
  const tree = treeOf(decisions, ({ decision }) => decision);
  const isTree = tree.some(({ answers }) => answers.length > 0);
  if (isTree) return { tops: tree, all: inOrder(tree), isTree, folds: decisions.length > FOLD_ABOVE ? foldsIn(tree) : [] };
  const sorted = byNeed(tree.map((branch) => ({ ...branch.item, branch }))).map(({ branch }) => branch);
  return { tops: sorted, all: sorted, isTree, folds: [] };
}

export const idOf = (branch: Decided) => branch.item.decision.id;
export const isUnder = (branch: Decided, top: Decided): boolean => branch.parent !== null && (branch.parent === top || isUnder(branch.parent, top));

/** The task with an arrow to each decision, and from those to the ones that follow from them. The item of the task itself is null. */
export function drawingOf(tops: Decided[], isShut: (branch: Decided) => boolean = () => false): Tree<Decided | null> {
  const below = (branches: Decided[]): Tree<Decided | null>[] => branches.map((branch) => ({ key: idOf(branch), item: branch, children: isShut(branch) ? [] : below(branch.answers) }));
  return { key: 'task', item: null, children: below(tops) };
}

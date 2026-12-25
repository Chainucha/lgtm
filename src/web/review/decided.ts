import { type Branch, treeOf } from '../../core/decisions.ts';
import type { Review } from '../api.ts';
import type { Tree } from '../shell/blocks.ts';
import { byNeed } from '../words.ts';

export type Decided = Branch<Review['decisions'][number]>;

/** A list is only as deep as what you decided. `isTree` is false while no decision follows from another, and then nothing hints at one. */
export type Decisions = { tops: Decided[]; isTree: boolean };

/** A tree keeps the order of asking, because sorting by need would tear it apart. */
export function readDecisions(decisions: Review['decisions']): Decisions {
  const tree = treeOf(decisions, ({ decision }) => decision);
  if (tree.some(({ answers }) => answers.length > 0)) return { tops: tree, isTree: true };
  return { tops: byNeed(tree.map((branch) => ({ ...branch.item, branch }))).map(({ branch }) => branch), isTree: false };
}

export const idOf = (branch: Decided) => branch.item.decision.id;

/** The task with an arrow to each decision, and from those to the ones that follow from them. The item of the task itself is null. */
export function drawingOf(tops: Decided[]): Tree<Decided | null> {
  const below = (branches: Decided[]): Tree<Decided | null>[] => branches.map((branch) => ({ key: idOf(branch), item: branch, children: below(branch.answers) }));
  return { key: 'task', item: null, children: below(tops) };
}

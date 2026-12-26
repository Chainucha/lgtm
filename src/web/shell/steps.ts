import type { StepLine } from '../../server/review.ts';

/** One block of a row of steps. Steps that don't fit stand together as `many`. */
export type StepBlock = { kind: 'one'; step: StepLine } | { kind: 'many'; count: number; state: 'past' | 'next' };
/** How wide things are, in px. `now` is the step the work is at. */
export type Widths = { block: number; many: number; arrow: number; now: (step: StepLine) => number };

export function widthOf(blocks: StepBlock[], { block, many, arrow, now }: Widths): number {
  const wide = (one: StepBlock) => (one.kind === 'many' ? many : one.step.state === 'now' ? now(one.step) : block);
  return blocks.reduce((sum, one) => sum + wide(one), arrow * Math.max(0, blocks.length - 1));
}

function join(blocks: StepBlock[], state: 'past' | 'next'): StepBlock[] {
  const isThat = (one: StepBlock) => one.kind === 'one' && one.step.state === state;
  const count = blocks.filter(isThat).length;
  const first = blocks.findIndex(isThat);
  return count < 2 ? blocks : blocks.flatMap((one, i): StepBlock[] => (i === first ? [{ kind: 'many', count, state }] : isThat(one) ? [] : [one]));
}

/** Where the work is, with the step before it and the step after it. */
export function around(steps: StepLine[]): StepLine[] {
  const at = steps.findIndex(({ state }) => state === 'now');
  return at < 0 ? steps.slice(-1) : steps.slice(Math.max(0, at - 1), at + 2);
}

/** All steps in one row. Where that is too wide, first the steps behind you stand together, then those to come. */
export function fitSteps(steps: StepLine[], room: number, widths: Widths): StepBlock[] {
  const all = steps.map((step): StepBlock => ({ kind: 'one', step }));
  const forms = [all, join(all, 'past'), join(join(all, 'past'), 'next')];
  return forms.find((blocks) => widthOf(blocks, widths) <= room) ?? forms.at(-1)!;
}

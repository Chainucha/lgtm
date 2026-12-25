import { Check, GitMerge, type LucideIcon, MessageSquare, OctagonAlert } from 'lucide-react';
import type { StepLine, TaskLine } from '../../server/review.ts';
import { iconOf } from './LoopShape.tsx';
import { around, fitSteps, type StepBlock, type Widths } from './steps.ts';
import { useWidth } from './useWidth.ts';

/** What a drawing of the steps needs of a task or a review. */
export type Stepped = Pick<TaskLine, 'steps' | 'alert' | 'asks'>;

const NOW = { red: 'border-red text-red', amber: 'border-amber text-amber', grey: 'border-text text-text' };

/** The icon says the state too, so it is not said by the colour alone. */
export function iconAt({ alert, asks }: Stepped, { who, does, state }: StepLine): LucideIcon {
  if (state === 'past') return Check;
  if (state === 'now' && alert === 'red') return OctagonAlert;
  if (state === 'now' && asks) return MessageSquare;
  return does === 'merge' ? GitMerge : iconOf(who);
}

export const lookAt = ({ alert }: Stepped, state: StepLine['state']) =>
  state === 'now' ? `border-2 bg-raised ${NOW[alert]}` : `border border-input text-soft ${state === 'next' ? 'border-dashed' : ''}`;

export const Arrow = ({ width }: { width: number }) => (
  <svg aria-hidden width={width} height="8" className="shrink-0 fill-input stroke-input">
    <path d={`M1 4H${width - 6}`} strokeWidth="1.5" strokeLinecap="round" />
    <path d={`M${width - 6} 0.5L${width - 1} 4L${width - 6} 7.5Z`} stroke="none" />
  </svg>
);

const ROW: Widths = { block: 24, many: 44, arrow: 14, now: ({ name }) => 46 + name.length * 9 };

const whereIn = (steps: StepLine[]) => {
  const at = steps.findIndex(({ state }) => state === 'now');
  return at < 0 ? 'All steps are done' : `Step ${at + 1} of ${steps.length}, ${steps[at]!.name}`;
};

const Row = ({ task, blocks }: { task: Stepped; blocks: StepBlock[] }) =>
  blocks.map((block, i) => (
    <span key={i} data-step-block className="flex min-w-0 items-center">
      {i > 0 && <Arrow width={ROW.arrow} />}
      <Block task={task} block={block} />
    </span>
  ));

/** The same row where it is only a picture, in a room of so many px. `near` leaves out all but the steps beside the one of now. */
export const Steps = ({ task, room, near = false }: { task: Stepped; room: number; near?: boolean }) => (
  <span role="img" aria-label={whereIn(task.steps)} className="flex h-8 items-center">
    <Row task={task} blocks={fitSteps(near ? around(task.steps) : task.steps, room, ROW)} />
  </span>
);

/** Where a task is, as one row of blocks with arrows. A press shows all steps with their names. */
export function StepRow({ task, says, onOpen }: { task: Stepped; says: string; onOpen: () => void }) {
  const { ref, width } = useWidth<HTMLButtonElement>();
  const { steps } = task;
  const name = `${whereIn(steps)}${says && steps.some(({ state }) => state === 'now') ? `, ${says.toLowerCase()}` : ''}`;
  return (
    <button ref={ref} type="button" aria-label={`${name}. Show all steps`} onClick={onOpen} className="group -mx-2 flex h-11 w-[calc(100%+1rem)] cursor-pointer items-center rounded-md px-2 hover:bg-panel focus-visible:outline-2 focus-visible:outline-ring">
      {width > 0 && <Row task={task} blocks={fitSteps(steps, width - 16, ROW)} />}
    </button>
  );
}

function Block({ task, block }: { task: Stepped; block: StepBlock }) {
  if (block.kind === 'many') {
    return <span className={`flex h-6 min-w-10 items-center justify-center gap-1 rounded-md px-1.5 text-small tabular-nums ${lookAt(task, block.state)}`}>{block.state === 'past' && <Check aria-hidden className="size-3.5" />}{block.count}</span>;
  }
  const { step } = block;
  const Icon = iconAt(task, step);
  if (step.state === 'now') return <span className={`flex h-8 min-w-0 items-center gap-1.5 rounded-md px-2 text-label font-bold ${lookAt(task, 'now')}`}><Icon aria-hidden className="size-4 shrink-0" /><span className="truncate">{step.name}</span></span>;
  return <span className={`flex size-6 shrink-0 items-center justify-center rounded-md ${lookAt(task, step.state)}`}><Icon aria-hidden className="size-3.5" /></span>;
}

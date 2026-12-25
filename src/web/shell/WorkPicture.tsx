import { Check } from 'lucide-react';
import { useState } from 'react';
import type { Card } from '../board/cards.ts';
import { ALERT_TEXT } from '../words.ts';
import { ICON } from './StatusMark.tsx';
import { Arrow, iconAt, lookAt, type Stepped } from './StepRow.tsx';
import { fitSteps, type Widths } from './steps.ts';

/** `flow` draws the steps, also where there is a picture. */
type Props = { card: Card; size: 'large' | 'small'; flow?: boolean };
const BOX = { large: 'h-44 w-full', small: 'h-12 w-16 rounded-md' };
/** A row of blocks says all it has to say in less room than a page. */
const DRAWN = { ...BOX, large: 'h-32 w-full' };

/** How work looks: its page, or else its steps as blocks with arrows. So every task has a face. */
export function WorkPicture({ card, size, flow = false }: Props) {
  const task = card.item.kind === 'task' ? card.item.task : null;
  // Its chat can need you while the task itself doesn't know that yet.
  const steps = task && { steps: task.steps, alert: card.alert, asks: card.mark === 'asks' };
  const [broken, setBroken] = useState<string | null>(null);
  const picture = flow ? null : task?.picture;
  if (picture && picture.src !== broken) {
    return (
      <img
        data-picture src={picture.src} width={picture.width} height={picture.height} alt="" loading="lazy" onError={() => setBroken(picture.src)}
        className={`${BOX[size]} shrink-0 bg-well object-cover object-left-top brightness-85 ${size === 'small' ? 'border border-line' : ''}`}
      />
    );
  }
  return (
    <span aria-hidden data-picture className={`${DRAWN[size]} flex shrink-0 items-center justify-center overflow-hidden bg-well`}>
      {!steps ? <Mark card={card} /> : size === 'large' ? <AllSteps task={steps} /> : <ThisStep task={steps} />}
    </span>
  );
}

/** A chat has no steps. */
function Mark({ card: { mark, alert } }: { card: Card }) {
  const Icon = ICON[mark] ?? Check;
  return <Icon data-step-block className={`size-6 ${ALERT_TEXT[alert]}`} />;
}

const LARGE: Widths = { block: 32, many: 52, arrow: 14, now: () => 32 };
const ROOM = 326;

const AllSteps = ({ task }: { task: Stepped }) => (
  <span className="flex items-center">
    {fitSteps(task.steps, ROOM, LARGE).map((block, i) => {
      const step = block.kind === 'one' ? block.step : null;
      const Icon = step && iconAt(task, step);
      const state = block.kind === 'one' ? block.step.state : block.state;
      return (
        <span key={i} data-step-block className="flex items-center">
          {i > 0 && <Arrow width={LARGE.arrow} />}
          <span className={`relative flex h-8 min-w-8 items-center justify-center rounded-lg text-small tabular-nums ${block.kind === 'many' ? 'px-3' : ''} ${lookAt(task, state)}`}>
            {Icon ? <Icon className="size-4" /> : block.kind === 'many' && block.count}
            {state === 'now' && <span className="absolute top-full left-1/2 mt-1.5 -translate-x-1/2 text-label whitespace-nowrap">{step?.name}</span>}
          </span>
        </span>
      );
    })}
  </span>
);

/** Only where it is, with the end of the way there and the start of the way on. */
function ThisStep({ task }: { task: Stepped }) {
  const { steps } = task;
  const at = steps.findIndex(({ state }) => state === 'now');
  const step = steps[at] ?? steps.at(-1);
  if (!step) return null;
  const Icon = iconAt(task, step);
  return (
    <>
      {(at > 0 || at < 0) && <Arrow width={14} />}
      <span data-step-block className={`flex size-6 shrink-0 items-center justify-center rounded-md ${lookAt(task, step.state)}`}><Icon className="size-3.5" /></span>
      {at >= 0 && at < steps.length - 1 && <Arrow width={14} />}
    </>
  );
}

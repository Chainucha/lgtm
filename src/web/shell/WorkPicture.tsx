import { Check } from 'lucide-react';
import { useState } from 'react';
import type { Card } from '../board/cards.ts';
import { ALERT_TEXT } from '../words.ts';
import { ICON } from './StatusMark.tsx';
import { Arrow, iconAt, lookAt, type Stepped, whereIn } from './StepRow.tsx';
import { around, fitSteps, type Widths, widthOf } from './steps.ts';
import { useWidth } from './useWidth.ts';

/** What a drawing needs of the work on a card. Its chat can need you while the task itself doesn't know that yet. */
export const steppedOf = ({ item, alert, mark }: Card): Stepped | null => (item.kind === 'task' ? { steps: item.task.steps, alert, asks: mark === 'asks' } : null);

/** `strip` is the left edge of a card that is seen from far away. `top`, `side` and `steps` fill the place that a tile or a card has for them. */
type Size = 'large' | 'small' | 'strip' | 'top' | 'side' | 'steps';
/** `flow` draws the steps, also where there is a picture. */
type Props = { card: Card; size: Size; flow?: boolean };
const BOX = { large: 'h-44 w-full', small: 'h-12 w-16 rounded-md', strip: 'h-full w-10', top: 'size-full', side: 'size-full', steps: 'size-full' };
/** A row of blocks says all it has to say in less room than a page. */
const DRAWN = { ...BOX, large: 'h-32 w-full' };

/** How work looks: its page, or else its steps as blocks with arrows. So every task has a face. */
export function WorkPicture({ card, size, flow = false }: Props) {
  const steps = steppedOf(card);
  const [broken, setBroken] = useState<string | null>(null);
  const picture = flow || card.item.kind !== 'task' ? null : size === 'top' ? card.item.task.wide : card.item.task.picture;
  if (picture && picture.src !== broken) {
    return (
      <img
        data-picture src={picture.src} width={picture.width} height={picture.height} alt="" loading="lazy" onError={() => setBroken(picture.src)}
        className={`${BOX[size]} shrink-0 bg-well object-cover object-left-top brightness-85 ${size === 'small' ? 'border border-line' : ''}`}
      />
    );
  }
  if (size === 'steps' && steps?.steps.length) return <Column task={steps} />;
  return (
    <span aria-hidden data-picture className={`${DRAWN[size]} flex shrink-0 items-center justify-center overflow-hidden ${size === 'large' || size === 'small' ? 'bg-well' : 'bg-quiet'}`}>
      {!steps?.steps.length ? <Mark card={card} /> : size === 'large' || size === 'top' ? <AllSteps task={steps} /> : <ThisStep task={steps} arrows={size === 'small'} />}
    </span>
  );
}

/** A chat has no steps, and a task may have none either. */
function Mark({ card: { mark, alert } }: { card: Card }) {
  const Icon = ICON[mark] ?? Check;
  return <Icon data-step-block className={`size-6 ${ALERT_TEXT[alert]}`} />;
}

const LARGE: Widths = { block: 32, many: 52, arrow: 14, now: () => 32 };
/** Beside the board there is less room than on a phone. */
const TIGHT: Widths = { block: 28, many: 48, arrow: 12, now: () => 28 };
const EDGE = 8;

const AllSteps = ({ task }: { task: Stepped }) => {
  const { ref, width } = useWidth<HTMLSpanElement>();
  const tight = width < widthOf(task.steps.map((step) => ({ kind: 'one', step })), LARGE) + EDGE * 2;
  const widths = tight ? TIGHT : LARGE;
  return (
    <span ref={ref} className="flex w-full items-center justify-center">
      {width > 0 && fitSteps(task.steps, width - EDGE * 2, widths).map((block, i) => {
        const step = block.kind === 'one' ? block.step : null;
        const Icon = step && iconAt(task, step);
        const state = block.kind === 'one' ? block.step.state : block.state;
        return (
          <span key={i} data-step-block className="flex items-center">
            {i > 0 && <Arrow width={widths.arrow} />}
            <span className={`relative flex items-center justify-center rounded-lg text-small tabular-nums ${tight ? 'h-7 min-w-7' : 'h-8 min-w-8'} ${block.kind === 'many' ? 'px-3' : ''} ${lookAt(task, state)}`}>
              {Icon ? <Icon className="size-4" /> : block.kind === 'many' && block.count}
              {state === 'now' && <span className="absolute top-full left-1/2 mt-1.5 -translate-x-1/2 text-label whitespace-nowrap">{step?.name}</span>}
            </span>
          </span>
        );
      })}
    </span>
  );
};

/** From top to bottom: the step behind it, the step it is at with its name, and the next one. Nothing else on the card says these, so this is read aloud. */
const Column = ({ task }: { task: Stepped }) => (
  <span role="img" aria-label={whereIn(task.steps)} data-picture className="flex size-full flex-col items-center justify-center overflow-hidden bg-quiet">
    {around(task.steps).map((step, i) => {
      const Icon = iconAt(task, step);
      return (
        <span key={i} data-step-block className="flex max-w-full flex-col items-center">
          {i > 0 && <span className="my-px flex h-3.5 rotate-90 items-center"><Arrow width={14} /></span>}
          <span className={`flex size-6 items-center justify-center rounded-md ${lookAt(task, step.state)}`}><Icon aria-hidden className="size-3.5" /></span>
          {step.state === 'now' && <span className="my-0.5 line-clamp-2 max-w-full px-1 text-center text-label break-words">{step.name}</span>}
        </span>
      );
    })}
  </span>
);

/** Only where it is, with the end of the way there and the start of the way on. */
function ThisStep({ task, arrows }: { task: Stepped; arrows: boolean }) {
  const { steps } = task;
  const at = steps.findIndex(({ state }) => state === 'now');
  const step = steps[at] ?? steps.at(-1);
  if (!step) return null;
  const Icon = iconAt(task, step);
  return (
    <>
      {arrows && at !== 0 && <Arrow width={14} />}
      <span data-step-block className={`flex size-6 shrink-0 items-center justify-center rounded-md ${lookAt(task, step.state)}`}><Icon className="size-3.5" /></span>
      {arrows && at >= 0 && at < steps.length - 1 && <Arrow width={14} />}
    </>
  );
}

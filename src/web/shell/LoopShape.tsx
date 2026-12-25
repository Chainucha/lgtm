import { Bot, ListChecks, type LucideIcon, SquareTerminal, User } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { LGTM, MAIN, type Step, YOU } from '../../core/loop.ts';
import { type Way, waysBack } from '../teams/edit.ts';
import { Head } from './Blocks.tsx';

/** Rows have a fixed height, so the arrows on the right need no measuring. `first` is the middle of the first step. In rem. */
const SIZE = {
  plan: { pitch: 6.5, first: 6.75, gap: 'h-10' },
  path: { pitch: 5.25, first: 1.75, gap: 'h-7' },
};
export const PITCH = SIZE.plan.pitch;
/** The room beside the steps for the arrows back and their words. */
const side = '[--side:7rem] lg:[--side:11rem]';

export const iconOf = (who: string): LucideIcon => ({ [MAIN]: SquareTerminal, [LGTM]: ListChecks, [YOU]: User })[who] ?? Bot;

type Props = {
  steps: Step[];
  label: string;
  /** One block, 4 rem high in a plan and 3.5 rem in a path. */
  step: (i: number) => ReactNode;
  /** What stands beside the arrow into step `i`. The last one comes after all steps. */
  gap?: (i: number) => ReactNode;
  /** The words at the arrow back from step `i`. */
  note: (i: number) => string;
  /** The arrows back that stand out, by the step they start at. */
  lit: (i: number) => boolean;
  /** Work went into step `i`. In a plan that says nothing. */
  came?: (i: number) => boolean;
  look?: 'plan' | 'path';
  list?: Ref<HTMLOListElement>;
  /** While a step is dragged, the arrows would point at the wrong rows. */
  dragged?: number | undefined;
};

/** How the arrows back look. A plan shows what can happen. A path also shows what did: solid happened, dashed not yet. */
const LOOK = {
  plan: { line: 'border-input', arrow: 'text-input', lit: 'border-primary', litArrow: 'text-primary' },
  path: { line: 'border-dashed border-input', arrow: 'text-input', lit: 'border-soft', litArrow: 'text-soft' },
};

/** A loop from top to bottom. Reading down is what happens when all goes well. The arrows on the right are the ways back. */
export function LoopShape({ steps, label, step, gap = () => null, note, lit, came = () => true, look = 'plan', list, dragged }: Props) {
  const ways = waysBack({ adviser: false, steps });
  const { pitch, first } = SIZE[look];
  const ends = look === 'plan';
  const room = 'pr-28 lg:pr-44';
  return (
    <div className={`relative w-full max-w-[39rem] ${ends ? 'mx-auto' : ''}`}>
      {ends && <Cap>You decide in Orca</Cap>}
      <ol {...(list && { ref: list })} aria-label={label} className={room}>
        {steps.map(({ id }, i) => (
          <li key={id} data-row={id} className={dragged === i ? 'relative z-10' : ''}>
            {(ends || i > 0) && <Gap look={look} solid={came(i)}>{gap(i)}</Gap>}
            {step(i)}
          </li>
        ))}
      </ol>
      {ends && <><div className={room}><Gap look={look} solid>{gap(steps.length)}</Gap></div><Cap>Tested with main and merged, or merged by you</Cap></>}
      {dragged === undefined && (
        <>
          {ways.map((way) => <WayBack key={way.target} way={way} both={ways.some(({ sources }) => sources.includes(way.target))} lit={way.sources.filter(lit)} look={look} />)}
          {steps.map(({ id }, i) => note(i) && (
            <p key={id} aria-hidden style={{ top: `${first + i * pitch - 0.55}rem`, left: `calc(100% - var(--side) + ${1.75 + ways.length * 0.75}rem)` }} className={`way-in absolute text-[13px] leading-tight text-dim ${side}`}>
              {note(i)}
            </p>
          ))}
        </>
      )}
    </div>
  );
}

const Cap = ({ children }: { children: string }) => <p className="flex h-9 w-fit items-center rounded-full border border-input bg-well px-4 text-[13px] text-soft">{children}</p>;

/** In a plan the arrow stands at the left, because the words of what is handed over need the room. */
const Gap = ({ look, solid, children }: { look: keyof typeof SIZE; solid: boolean; children: ReactNode }) => {
  const at = look === 'plan' ? 'left-8' : 'left-1/2';
  return (
    <div className={`group/gap relative flex items-center ${SIZE[look].gap}`}>
      <span aria-hidden className={`absolute top-0 bottom-2 -translate-x-1/2 border-l-2 border-input ${solid ? '' : 'border-dashed'} ${at}`} />
      <Head to="down" className={`bottom-0 -translate-x-1/2 text-input ${at}`} />
      {children}
    </div>
  );
};

/** The words at the steps say the same, so the arrows are only for the eye. */
function WayBack({ way: { target, sources, out }, both, lit, look }: { way: Way; both: boolean; lit: number[]; look: keyof typeof LOOK }) {
  const { pitch, first } = SIZE[look];
  const middle = (i: number) => first + i * pitch;
  // Another arrow leaves the middle of this step, so this one comes in below it.
  const end = middle(target) + (both ? 0.875 : 0);
  const at = { left: 'calc(100% - var(--side))', width: `${1.25 + out * 0.75}rem`, top: `${end}rem` };
  const { line, arrow, lit: litLine, litArrow } = LOOK[look];
  const back = (from: number, colour: string) => (
    <div key={`${colour} ${from}`} style={{ ...at, height: `${middle(from) - end + 0.125}rem` }} className={`absolute rounded-r-lg border-y-2 border-r-2 ${colour} ${side}`} />
  );
  return (
    <div aria-hidden className={`way-in ${side}`}>
      {back(sources.at(-1)!, line)}
      {sources.slice(0, -1).map((i) => <div key={i} style={{ ...at, top: `${middle(i)}rem` }} className={`absolute border-t-2 ${line} ${side}`} />)}
      {lit.map((i) => back(i, litLine))}
      <Head to="left" style={{ left: 'calc(100% - var(--side))', top: `calc(${end}rem - 4px)` }} className={`${lit.length ? litArrow : arrow} ${side}`} />
    </div>
  );
}

/** Between two arrows back that run below each other, in px. Their words stand in between. */
const LANE = 26;
const FIRST_LANE = 16;

type RowProps = Pick<Props, 'steps' | 'label' | 'step' | 'note' | 'lit'> & { came: (i: number) => boolean; block: number; gap: number };

/** The same loop from left to right. The ways back run below it. */
export function LoopRow({ steps, label, step, note, lit, came, block, gap }: RowProps) {
  const ways = waysBack({ adviser: false, steps });
  // Work leaves a block near its left edge and comes back near its right one, so the two never cross.
  const leaves = (i: number) => i * (block + gap) + block * 0.25;
  const enters = (i: number) => i * (block + gap) + block * 0.75;
  const laneOf = (i: number) => FIRST_LANE + (ways.find(({ sources }) => sources.includes(i))?.out ?? 0) * LANE;
  const back = (from: number, to: number) => {
    const y = laneOf(from);
    return `M${leaves(from)} 0V${y - 8}q0 8 -8 8H${enters(to) + 8}q-8 0 -8 -8V8`;
  };
  // Two dashed lines over each other would look solid, so a shorter one only comes down to the longest.
  const drawn = ways
    .flatMap(({ target, sources }) => sources.map((from) => ({ from, went: lit(from), d: lit(from) || from === sources.at(-1) ? back(from, target) : `M${leaves(from)} 0V${laneOf(from)}` })))
    .sort((a, b) => Number(a.went) - Number(b.went));
  const width = steps.length * block + (steps.length - 1) * gap;
  const height = Math.max(0, ...steps.map((_, i) => (note(i) ? laneOf(i) + 24 : 0)));
  return (
    <div style={{ width }}>
      <ol aria-label={label} className="flex" style={{ gap }}>
        {steps.map(({ id }, i) => (
          <li key={id} className="relative flex shrink-0 *:w-full" style={{ width: block }}>
            {i > 0 && (
              <span aria-hidden className="absolute top-1/2 h-0" style={{ left: -gap, width: gap }}>
                <span className={`absolute -top-px right-2 left-0 border-t-2 border-input ${came(i) ? '' : 'border-dashed'}`} />
                <Head to="right" className="-top-[5px] right-0 text-input" />
              </span>
            )}
            {step(i)}
          </li>
        ))}
      </ol>
      <div aria-hidden className="relative" style={{ height }}>
        <svg width={width} height={height} className="way-in absolute fill-none stroke-2">
          {drawn.map(({ from, went, d }) => <path key={from} d={d} className={went ? 'stroke-soft' : 'stroke-input'} {...(!went && { strokeDasharray: '5 4' })} />)}
        </svg>
        {ways.map(({ target, sources }) => <Head key={target} to="up" style={{ left: enters(target) - 5 }} className={`top-0 ${sources.some(lit) ? 'text-soft' : 'text-input'}`} />)}
        {steps.map(({ id }, i) => note(i) && (
          <p key={id} style={{ right: width - leaves(i) + 8, top: laneOf(i) + 4 }} className="way-in absolute text-[13px] leading-[18px] whitespace-nowrap text-dim">{note(i)}</p>
        ))}
      </div>
    </div>
  );
}

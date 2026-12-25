import { Bot, ChevronLeft, ListChecks, type LucideIcon, SquareTerminal, User } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { LGTM, MAIN, type Step, YOU } from '../../core/loop.ts';
import { type Way, waysBack } from '../teams/edit.ts';

/** All rows have a fixed height, so the lines on the right need no measuring. In rem. */
export const PITCH = 6.5;
const FIRST = 6.75;
const middle = (i: number) => FIRST + i * PITCH;
/** The room beside the steps for the lines back and their words. */
const side = '[--side:7rem] lg:[--side:11rem]';

export const iconOf = (who: string): LucideIcon => ({ [MAIN]: SquareTerminal, [LGTM]: ListChecks, [YOU]: User })[who] ?? Bot;

type Props = {
  steps: Step[];
  label: string;
  /** One row, 4 rem high. */
  step: (i: number) => ReactNode;
  /** What stands between the step before and step `i`, 2.5 rem high. The last one comes after all steps. */
  gap?: (i: number) => ReactNode;
  /** The words beside step `i`. */
  note: (i: number) => string;
  /** The lines back that stand out, by the step they start at. */
  lit: (i: number) => boolean;
  look?: 'plan' | 'path';
  list?: Ref<HTMLOListElement>;
  /** While a step is dragged, the lines would point at the wrong rows. */
  dragged?: number | undefined;
};

/** How the lines back look. A plan shows what can happen. A path also shows what did: solid happened, dashed not yet. */
const LOOK = {
  plan: { line: 'border-input', arrow: 'text-input', lit: 'border-primary', litArrow: 'text-primary' },
  path: { line: 'border-dashed border-input', arrow: 'text-input', lit: 'border-soft', litArrow: 'text-soft' },
};

/** A loop as a drawing. Reading down is what happens when all goes well. The line on the right is the way back. */
export function LoopShape({ steps, label, step, gap = () => null, note, lit, look = 'plan', list, dragged }: Props) {
  const ways = waysBack({ adviser: false, steps });
  const room = 'pr-28 lg:pr-44';
  return (
    <div className={`relative w-full max-w-[39rem] ${look === 'plan' ? 'mx-auto' : ''}`}>
      <Cap>You decide in Orca</Cap>
      <ol {...(list && { ref: list })} aria-label={label} className={room}>
        {steps.map(({ id }, i) => (
          <li key={id} data-row={id} className={dragged === i ? 'relative z-10' : ''}>
            <Gap>{gap(i)}</Gap>
            {step(i)}
          </li>
        ))}
      </ol>
      <div className={room}><Gap>{gap(steps.length)}</Gap></div>
      <Cap>Ready for you to merge</Cap>
      {dragged === undefined && (
        <>
          {ways.map((way) => <WayBack key={way.target} way={way} lit={way.sources.filter(lit)} look={look} />)}
          {steps.map(({ id }, i) => note(i) && (
            <p key={id} aria-hidden style={{ top: `${middle(i) - 0.55}rem`, left: `calc(100% - var(--side) + ${1.75 + ways.length * 0.75}rem)` }} className={`way-in absolute text-[13px] leading-tight text-dim ${side}`}>
              {note(i)}
            </p>
          ))}
        </>
      )}
    </div>
  );
}

const Cap = ({ children }: { children: string }) => <p className="flex h-9 w-fit items-center rounded-full bg-well px-4 text-[13px] text-soft">{children}</p>;

const Gap = ({ children }: { children: ReactNode }) => (
  <div className="group/gap relative flex h-10 items-center">
    <span aria-hidden className="absolute inset-y-0 left-8 w-px bg-input" />
    {children}
  </div>
);

/** The words at the steps say the same, so the lines are only for the eye. */
function WayBack({ way: { target, sources, out }, lit, look }: { way: Way; lit: number[]; look: keyof typeof LOOK }) {
  const at = { left: 'calc(100% - var(--side))', width: `${1.25 + out * 0.75}rem`, top: `${middle(target)}rem` };
  const { line, arrow, lit: litLine, litArrow } = LOOK[look];
  const back = (from: number, colour: string) => (
    <div key={`${colour} ${from}`} style={{ ...at, height: `${(from - target) * PITCH + 0.125}rem` }} className={`absolute rounded-r-lg border-y-2 border-r-2 ${colour} ${side}`} />
  );
  return (
    <div aria-hidden className={`way-in ${side}`}>
      {back(sources.at(-1)!, line)}
      {sources.slice(0, -1).map((i) => <div key={i} style={{ ...at, top: `${middle(i)}rem` }} className={`absolute border-t-2 ${line} ${side}`} />)}
      {lit.map((i) => back(i, litLine))}
      <ChevronLeft style={{ left: 'calc(100% - var(--side) - 0.35rem)', top: `${middle(target) - 0.44}rem` }} className={`absolute size-4 ${lit.length ? litArrow : arrow} ${side}`} />
    </div>
  );
}

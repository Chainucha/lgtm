import { Bot, ChevronLeft, GripVertical, ListChecks, type LucideIcon, Plus, SquareTerminal, User } from 'lucide-react';
import { type KeyboardEvent, type PointerEvent, useLayoutEffect, useRef, useState } from 'react';
import { LGTM, MAIN, type Step, type Team, YOU } from '../../core/loop.ts';
import { whoIs } from '../words.ts';
import { type StepProblem, waysBack } from './edit.ts';

/** All rows have a fixed height, so the lines on the right need no measuring. In rem. */
const PITCH = 6.5;
const FIRST = 6.75;
const DRAG_FROM_PX = 6;
const middle = (i: number) => FIRST + i * PITCH;

export const iconOf = (who: string): LucideIcon => ({ [MAIN]: SquareTerminal, [LGTM]: ListChecks, [YOU]: User })[who] ?? Bot;

type Props = {
  team: Team;
  problems: StepProblem[];
  chosen: string | null;
  onChoose: (id: string) => void;
  onOpen: () => void;
  onAdd: (at: number) => void;
  onMove: (from: number, to: number) => void;
};

/** Reading down is what happens when all goes well. The line on the right is the way back. */
export function LoopView({ team, problems, chosen, onChoose, onOpen, onAdd, onMove }: Props) {
  const { steps } = team;
  const list = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<{ from: number; by: number; to: number } | null>(null);
  const press = useRef<{ from: number; y: number; moved: boolean } | null>(null);
  const ways = waysBack(team);
  useRowMotion(list, steps.map(({ id }) => id));
  const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize);

  const handlers = (i: number) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      if (event.button === 0) press.current = { from: i, y: event.clientY, moved: false };
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      const start = press.current;
      if (!start) return;
      const by = event.clientY - start.y;
      if (!start.moved && Math.abs(by) < DRAG_FROM_PX) return;
      if (!start.moved) event.currentTarget.setPointerCapture(event.pointerId);
      start.moved = true;
      setDrag({ from: start.from, by, to: Math.max(0, Math.min(steps.length - 1, start.from + Math.round(by / (PITCH * rem())))) });
    },
    onPointerUp: () => {
      if (drag && drag.to !== drag.from) onMove(drag.from, drag.to);
      setDrag(null);
    },
    onPointerCancel: () => {
      press.current = null;
      setDrag(null);
    },
  });
  const shiftOf = (i: number) => {
    if (!drag) return undefined;
    if (i === drag.from) return `translateY(${drag.by}px)`;
    if (i > drag.from && i <= drag.to) return `translateY(-${PITCH}rem)`;
    if (i < drag.from && i >= drag.to) return `translateY(${PITCH}rem)`;
    return undefined;
  };

  const focusStep = (i: number) => list.current?.querySelector<HTMLElement>(`[data-step="${steps[i]?.id}"]`)?.focus();
  const onKeyDown = (event: KeyboardEvent, i: number) => {
    const to = { ArrowUp: i - 1, ArrowDown: i + 1, Home: 0, End: steps.length - 1 }[event.key];
    if (event.key === 'Escape' && drag) return (press.current = null, setDrag(null));
    if (to === undefined || !steps[to]) return;
    event.preventDefault();
    if (event.altKey) return onMove(i, to);
    onChoose(steps[to]!.id);
    focusStep(to);
  };

  return (
    <div className="relative mx-auto w-full max-w-[39rem]">
      <Cap>You decide in Orca</Cap>
      <ol ref={list} aria-label={`Steps of ${team.name}`} className="pr-28 lg:pr-44">
        {steps.map((step, i) => {
          const own = problems.filter((one) => one.step === i);
          const problem = own.find(({ tone }) => tone === 'red') ?? own[0];
          const Icon = iconOf(step.who);
          const target = steps.find(({ id }, at) => id === step.if_fails && at < i);
          const current = step.id === chosen;
          return (
            <li key={step.id} data-row={step.id} className={drag?.from === i ? 'relative z-10' : ''}>
              <Gap text={i ? steps[i - 1]!.hands_over : ''} label={i ? `Add a step after ${steps[i - 1]!.name}` : `Add a step before ${step.name}`} onAdd={() => onAdd(i)} hidden={!!drag} />
              <button
                type="button"
                data-step={step.id}
                aria-pressed={current}
                tabIndex={current || (!chosen && !i) ? 0 : -1}
                onClick={() => {
                  if (press.current?.moved) return void (press.current = null);
                  press.current = null;
                  onChoose(step.id);
                  onOpen();
                }}
                onKeyDown={(event) => onKeyDown(event, i)}
                {...handlers(i)}
                style={{ transform: shiftOf(i) }}
                className={`group flex h-16 w-full touch-pan-y items-center gap-3 rounded-lg border bg-raised px-3 text-left shadow-card select-none hover:bg-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${problem ? (problem.tone === 'red' ? 'border-red' : 'border-amber') : current ? 'border-ring' : 'border-faint hover:border-line'} ${current ? 'bg-lift ring-1 ring-ring' : ''} ${drag ? (drag.from === i ? 'cursor-grabbing bg-lift shadow-float' : 'motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-settle') : 'cursor-pointer'}`}
              >
                <span aria-hidden className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${step.who === YOU ? 'bg-primary text-primary-foreground' : 'bg-secondary'}`}><Icon className="size-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{step.name || 'No name yet'}</span>
                  <span className={`block truncate text-[13px] leading-[18px] ${problem ? (problem.tone === 'red' ? 'text-red' : 'text-amber') : 'text-soft'}`}>{problem?.short ?? whoIs(step.who)}</span>
                </span>
                <span className="sr-only">Step {i + 1} of {steps.length}. {target ? `If it fails, back to ${target.name}.` : 'If it fails, it is tried again.'}</span>
                <GripVertical aria-hidden className="size-4 shrink-0 text-dim opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
              </button>
            </li>
          );
        })}
      </ol>
      <div className="pr-28 lg:pr-44"><Gap text={steps.at(-1)?.hands_over ?? ''} label={`Add a step after ${steps.at(-1)?.name}`} onAdd={() => onAdd(steps.length)} hidden={!!drag} /></div>
      <Cap>Ready for you to merge</Cap>
      {!drag && ways.map((way) => <WayBack key={way.target} {...way} steps={steps} chosen={steps.findIndex(({ id }) => id === chosen)} />)}
      {!drag && steps.map((step, i) => (ways.some(({ sources }) => sources.includes(i)) ? (
        <p key={step.id} aria-hidden style={{ top: `${middle(i) - 0.55}rem`, left: `calc(100% - var(--side) + ${1.75 + ways.length * 0.75}rem)` }} className="way-in absolute text-[13px] leading-tight text-dim [--side:7rem] lg:[--side:11rem]">
          {step.who === YOU ? 'if you want changes' : 'if it fails'}
        </p>
      ) : null))}
    </div>
  );
}

const Cap = ({ children }: { children: string }) => <p className="flex h-9 w-fit items-center rounded-full bg-well px-4 text-[13px] text-soft">{children}</p>;

function Gap({ text, label, onAdd, hidden }: { text: string; label: string; onAdd: () => void; hidden: boolean }) {
  return (
    <div className="relative flex h-10 items-center">
      <span aria-hidden className="absolute inset-y-0 left-8 w-px bg-input" />
      {/* Not a Tab stop: "Add step after" in the editor does the same. */}
      <button type="button" tabIndex={-1} aria-label={label} title={label} onClick={onAdd} className={`absolute left-8 flex size-6 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full border border-input bg-page text-soft hover:border-ring hover:text-text ${hidden ? 'invisible' : ''}`}><Plus aria-hidden className="size-3.5" /></button>
      <span className="ml-14 truncate text-[13px] text-dim">{text}</span>
    </div>
  );
}

const side = '[--side:7rem] lg:[--side:11rem]';
/** The words at the steps and in the buttons say the same, so the lines are only for the eye. */
function WayBack({ target, sources, out, chosen }: { target: number; sources: number[]; out: number; steps: Step[]; chosen: number }) {
  const width = 1.25 + out * 0.75;
  const last = sources.at(-1)!;
  const at = { left: 'calc(100% - var(--side))', width: `${width}rem` };
  const lit = sources.includes(chosen);
  return (
    <div aria-hidden className={`way-in ${side}`}>
      <div style={{ ...at, top: `${middle(target)}rem`, height: `${(last - target) * PITCH}rem` }} className={`absolute rounded-r-lg border-y-2 border-r-2 border-input ${side}`} />
      {sources.slice(0, -1).map((i) => <div key={i} style={{ ...at, top: `${middle(i)}rem` }} className={`absolute border-t-2 border-input ${side}`} />)}
      {lit && <div style={{ ...at, top: `${middle(target)}rem`, height: `${(chosen - target) * PITCH + 0.125}rem` }} className={`absolute rounded-r-lg border-y-2 border-r-2 border-primary ${side}`} />}
      <ChevronLeft style={{ left: 'calc(100% - var(--side) - 0.35rem)', top: `${middle(target) - 0.44}rem` }} className={`absolute size-4 ${lit ? 'text-primary' : 'text-input'} ${side}`} />
    </div>
  );
}

/** Rows slide from where they were to where they are now, so you see what moved. */
function useRowMotion(list: React.RefObject<HTMLOListElement | null>, ids: string[]) {
  const before = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const rows = [...(list.current?.children ?? [])] as HTMLElement[];
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const row of rows) {
      const was = before.current.get(row.dataset.row!);
      if (calm || !before.current.size) continue;
      if (was === undefined) row.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' });
      else if (was !== row.offsetTop) row.animate([{ transform: `translateY(${was - row.offsetTop}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    }
    before.current = new Map(rows.map((row) => [row.dataset.row!, row.offsetTop]));
  }, [ids.join()]);
}

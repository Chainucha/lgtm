import { GripVertical, Plus, Undo2 } from 'lucide-react';
import { type KeyboardEvent, type PointerEvent, useLayoutEffect, useRef, useState } from 'react';
import { type Step, type Team, YOU } from '../../core/loop.ts';
import { Head } from '../shell/Blocks.tsx';
import { Cap, iconOf, LoopShape, PITCH } from '../shell/LoopShape.tsx';
import { whoIs } from '../words.ts';
import { type StepProblem, waysBack } from './edit.ts';

export { iconOf };
const DRAG_FROM_PX = 6;

const worstOf = (problems: StepProblem[], i: number) => {
  const own = problems.filter(({ step }) => step === i);
  return own.find(({ tone }) => tone === 'red') ?? own[0];
};
const EDGE = { red: 'border-red', amber: 'border-amber' };
const WORDS = { red: 'text-red', amber: 'text-amber' };

function Named({ step, problem }: { step: Step; problem: StepProblem | undefined }) {
  const Icon = iconOf(step.who);
  return (
    <>
      <span aria-hidden className={`flex size-10 shrink-0 items-center justify-center rounded-lg ${step.who === YOU ? 'bg-primary text-primary-foreground' : 'bg-secondary'}`}><Icon className="size-5" /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{step.name || 'No name yet'}</span>
        <span className={`block truncate text-small ${problem ? WORDS[problem.tone] : 'text-soft'}`}>{problem?.short ?? whoIs(step.who)}</span>
      </span>
    </>
  );
}

const Down = ({ children }: { children?: string | undefined }) => (
  <div className="relative flex h-8 items-center">
    <span aria-hidden className="absolute top-0 bottom-2 left-8 -translate-x-1/2 border-l-2 border-input" />
    <Head to="down" className="bottom-0 left-8 -translate-x-1/2 text-input" />
    <span className="ml-14 truncate text-small text-dim">{children}</span>
  </div>
);

/** The loop where there is no room beside it. A step opens in a sheet, which also moves it, and its way back stands in its block. */
export function PhoneLoop({ team: { name, steps }, problems, onOpen }: { team: Team; problems: StepProblem[]; onOpen: (id: string) => void }) {
  const list = useRef<HTMLOListElement>(null);
  useRowMotion(list, steps.map(({ id }) => id));
  return (
    <div>
      <Cap>You decide in your terminal</Cap>
      <ol ref={list} aria-label={`Steps of ${name}`}>
        {steps.map((step, i) => {
          const problem = worstOf(problems, i);
          const target = steps.find(({ id }, at) => id === step.if_fails && at < i);
          return (
            <li key={step.id} data-row={step.id}>
              <Down>{steps[i - 1]?.hands_over}</Down>
              <button type="button" data-step={step.id} onClick={() => onOpen(step.id)} className={`flex h-14 w-full cursor-pointer items-center gap-3 rounded-lg border bg-raised px-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring active:bg-lift ${problem ? EDGE[problem.tone] : 'border-input'}`}>
                <Named step={step} problem={problem} />
                {target && <span className="flex max-w-28 shrink-0 items-center gap-1.5 text-small text-soft"><Undo2 aria-hidden className="size-4 shrink-0" /><span className="sr-only">If it fails, back to </span><span className="truncate">{target.name}</span></span>}
              </button>
            </li>
          );
        })}
      </ol>
      <Down>{steps.at(-1)?.hands_over}</Down>
      <Cap>Tested with main and merged, or merged by you</Cap>
    </div>
  );
}

type Props = {
  team: Team;
  problems: StepProblem[];
  chosen: string | null;
  onChoose: (id: string) => void;
  onAdd: (at: number) => void;
  onMove: (from: number, to: number) => void;
};

/** The loop of a team, to choose, move and add steps. */
export function LoopView({ team, problems, chosen, onChoose, onAdd, onMove }: Props) {
  const { steps } = team;
  const list = useRef<HTMLOListElement>(null);
  const [drag, setDrag] = useState<{ from: number; by: number; to: number } | null>(null);
  const press = useRef<{ from: number; y: number; moved: boolean } | null>(null);
  const ways = waysBack(team);
  useRowMotion(list, steps.map(({ id }) => id));
  const rem = () => parseFloat(getComputedStyle(document.documentElement).fontSize);

  const handlers = (i: number) => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      // A finger scrolls the page. The editor of a step has buttons that move it.
      if (event.button === 0 && event.pointerType === 'mouse') press.current = { from: i, y: event.clientY, moved: false };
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

  const row = (i: number) => {
    const step = steps[i]!;
    const problem = worstOf(problems, i);
    const target = steps.find(({ id }, at) => id === step.if_fails && at < i);
    const current = step.id === chosen;
    return (
      <button
        type="button"
        data-step={step.id}
        aria-pressed={current}
        tabIndex={current || (!chosen && !i) ? 0 : -1}
        onClick={() => {
          if (press.current?.moved) return void (press.current = null);
          press.current = null;
          onChoose(step.id);
        }}
        onKeyDown={(event) => onKeyDown(event, i)}
        {...handlers(i)}
        style={{ transform: shiftOf(i) }}
        className={`group flex h-16 w-full items-center gap-3 rounded-lg border bg-raised px-3 text-left select-none hover:bg-lift focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${problem ? EDGE[problem.tone] : current ? 'border-ring' : 'border-input'} ${current ? 'bg-lift ring-1 ring-ring' : ''} ${drag ? (drag.from === i ? 'cursor-grabbing bg-lift shadow-float' : 'motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-settle') : 'cursor-pointer'}`}
      >
        <Named step={step} problem={problem} />
        <span className="sr-only">Step {i + 1} of {steps.length}. {target ? `If it fails, back to ${target.name}.` : 'If it fails, it is tried again.'}</span>
        <GripVertical aria-hidden className="size-4 shrink-0 text-dim opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
      </button>
    );
  };
  const gap = (i: number) => {
    const before = steps[i - 1];
    return <Add text={before?.hands_over ?? ''} label={before ? `Add a step after ${before.name}` : `Add a step before ${steps[0]?.name}`} onAdd={() => onAdd(i)} hidden={!!drag} />;
  };
  /** Steps on one line say it once, at the lowest of them. Your own step has its own words. */
  const note = (i: number) => {
    const way = ways.find(({ sources }) => sources.includes(i));
    if (!way) return '';
    if (steps[i]!.who === YOU) return 'if you want changes';
    return way.sources.findLast((one) => steps[one]!.who !== YOU) === i ? 'if it fails' : '';
  };

  return <LoopShape steps={steps} label={`Steps of ${team.name}`} list={list} step={row} gap={gap} note={note} lit={(i) => steps[i]!.id === chosen} dragged={drag?.from} />;
}

/** The button shows when you point at the gap. It is too small for a finger, and it is no Tab stop: "Add step after" in the editor does the same. */
const Add = ({ text, label, onAdd, hidden }: { text: string; label: string; onAdd: () => void; hidden: boolean }) => (
  <>
    <button type="button" tabIndex={-1} aria-label={label} title={label} onClick={onAdd} className={`absolute left-8 flex size-6 -translate-x-1/2 cursor-pointer items-center justify-center rounded-full border border-input bg-page text-soft opacity-0 group-hover/gap:opacity-100 hover:border-ring hover:text-text focus-visible:opacity-100 pointer-coarse:hidden ${hidden ? 'invisible' : ''}`}><Plus aria-hidden className="size-3.5" /></button>
    <span className="ml-14 truncate text-small text-dim">{text}</span>
  </>
);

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

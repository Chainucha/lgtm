import type { ReactFlowInstance } from '@xyflow/react';
import { type RefObject, useEffect, useRef } from 'react';
import type { Level } from './cards.ts';

const STEP = 24;
const ARROWS: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const LEVELS: Record<string, Level> = { 1: 'far', 2: 'middle', 3: 'close' };

type Box = { id: string; x: number; y: number };

/** The nearest one in a direction. Something straight ahead wins from something at the side. */
export function nextIn(from: Box, all: Box[], [dx, dy]: [number, number]): Box | undefined {
  const ahead = all.flatMap((one) => {
    const [x, y] = [one.x - from.x, one.y - from.y];
    const along = x * dx + y * dy;
    const aside = Math.abs(x * dy + y * dx);
    return along > 1 ? [{ one, far: along + aside * 2 }] : [];
  });
  return ahead.sort((a, b) => a.far - b.far)[0]?.one;
}

type Keys = {
  flow: Pick<ReactFlowInstance<any>, 'getNodes'>;
  needs: string[];
  focus: (id: string) => void;
  move?: (id: string, by: { x: number; y: number }) => void;
  /** Where an arrow goes, when something else than the place decides it. */
  along?: (id: string, arrow: string) => string | null;
  zoom: (level: Level) => void;
  showAll: () => void;
};

/** Listens on the whole page, except in a menu or a window. The View menu shows these keys, so they work wherever you are. */
export function usePageKeys(onKey: (event: KeyboardEvent) => void) {
  const latest = useRef(onKey);
  latest.current = onKey;
  useEffect(() => {
    const listen = (event: KeyboardEvent) => !(event.target as HTMLElement).closest?.('[role=menu], [role=dialog]') && latest.current(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
}

/** N goes to the next row or tile that needs you. */
export function useNeedsKey(area: RefObject<HTMLElement | null>, on = true) {
  usePageKeys((event) => {
    if (!on || event.key.toLowerCase() !== 'n' || event.ctrlKey || event.metaKey || event.altKey || (event.target as HTMLElement).closest?.('textarea, input, select')) return;
    const rows = [...(area.current?.querySelectorAll<HTMLElement>('[data-needs] :is(a, button)') ?? [])].filter((one) => one.checkVisibility());
    rows[(rows.indexOf(document.activeElement as HTMLElement) + 1) % rows.length]?.focus();
  });
}

/** Keys on the canvas. Tab stops at one card, and the arrows go to the others. */
export function boardKeys({ flow, needs, focus, move, along, zoom, showAll }: Keys) {
  return (event: KeyboardEvent) => {
    const target = event.target as HTMLElement;
    if (target.closest('textarea, input, select') || event.ctrlKey || event.metaKey || event.altKey) return;
    const all = flow.getNodes().filter(({ type }) => type === 'card' || type === 'note').map(({ id, position, width = 0, height = 0 }) => ({ id, x: position.x + width / 2, y: position.y + height / 2 }));
    const id = target.closest<HTMLElement>('.react-flow__node')?.dataset.id;
    const here = all.find((one) => one.id === id);
    const arrow = ARROWS[event.key];
    const run = () => {
      if (arrow && here && event.shiftKey && move) return move(here.id, { x: arrow[0] * STEP, y: arrow[1] * STEP });
      if (arrow && here) return focus(along?.(here.id, event.key) ?? nextIn(here, all, arrow)?.id ?? here.id);
      if (event.key === 'Home' && here && all[0]) return focus(all[0].id);
      if (event.key.toLowerCase() === 'n' && needs.length) return focus(needs[(needs.indexOf(id ?? '') + 1) % needs.length]!);
      if (LEVELS[event.key]) return zoom(LEVELS[event.key]!);
      if (event.key === '0') return showAll();
      return 'nothing';
    };
    if (run() !== 'nothing') event.preventDefault();
  };
}

import { type FocusEvent, useEffect, useLayoutEffect, useReducer, useRef, useState } from 'react';
import { useMedia } from '../shell/useMedia.ts';
import { type AgentsView, goneFrom, hold } from './agents.ts';

const LEAVE_MS = 4_000;
/** As long as the transition of `Folds`. */
const FOLD_MS = 180;
const NONE: ReadonlySet<string> = new Set();

/** Where the keyboard goes on when the thing it was at folded away. */
export const overId = (block: string) => `over ${block}`;
export const EARLIER_ID = 'earlier';

/**
 * While the mouse or the keyboard is in the list, nothing in it moves. A few seconds later it catches up, and what is over folds away first.
 * `gone` holds the blocks and helpers that fold right now.
 */
export function useSteady(next: AgentsView) {
  const [mouse, setMouse] = useState(false);
  const [keys, setKeys] = useState(false);
  const [held, setHeld] = useState(false);
  const inside = mouse || keys;
  useEffect(() => {
    if (inside) return setHeld(true);
    const timer = setTimeout(() => setHeld(false), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [inside]);

  // With another window in front, a mouse that rests here is not yours any more.
  useEffect(() => {
    const leave = () => {
      setMouse(false);
      setKeys(false);
    };
    const hide = () => document.visibilityState === 'hidden' && leave();
    window.addEventListener('blur', leave);
    document.addEventListener('visibilitychange', hide);
    return () => {
      window.removeEventListener('blur', leave);
      document.removeEventListener('visibilitychange', hide);
    };
  }, []);

  const calm = useMedia('(prefers-reduced-motion: reduce)');
  const drawn = useRef(next);
  const newest = useRef(next);
  const [, drawAgain] = useReducer((times: number) => times + 1, 0);
  const kept = hold(drawn.current, next);
  const leaving = inside || held || calm ? NONE : goneFrom(kept, next);
  const view = inside || held || leaving.size ? kept : next;
  useEffect(() => {
    drawn.current = view;
    newest.current = next;
  });
  const going = [...leaving].join();
  useEffect(() => {
    if (!going) return;
    const timer = setTimeout(() => {
      drawn.current = newest.current;
      drawAgain();
    }, FOLD_MS);
    return () => clearTimeout(timer);
  }, [going]);

  const focused = useRef<{ element: Element; block: string } | null>(null);
  useLayoutEffect(() => {
    if (!focused.current || focused.current.element.isConnected) return;
    const { block } = focused.current;
    focused.current = null;
    if (document.activeElement === document.body) (document.getElementById(overId(block)) ?? document.getElementById(EARLIER_ID))?.focus({ preventScroll: true });
  });

  const handlers = {
    // A mouse that was here all the time only moves when you come back to it.
    onPointerMove: () => setMouse(true),
    onPointerEnter: () => setMouse(true),
    onPointerLeave: () => setMouse(false),
    onKeyDown: () => setKeys(true),
    onFocus: ({ target }: FocusEvent) => {
      // After a click the focus stays behind, also when the mouse is long gone. That is not somebody who reads here.
      setKeys(target.matches(':focus-visible'));
      focused.current = { element: target, block: target.closest<HTMLElement>('[data-block]')?.dataset.block ?? '' };
    },
    onBlur: ({ target }: FocusEvent) => {
      setKeys(false);
      // When the whole window loses the focus, it comes back to the same place.
      if (document.activeElement !== target) focused.current = null;
    },
  };
  return { view, gone: leaving, handlers };
}

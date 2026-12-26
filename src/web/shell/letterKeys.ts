import { useEffect, useRef } from 'react';
import { useKept } from '../api.ts';

/** Someone who speaks to the computer presses letters by accident, so they can be turned off. */
export const useLetterKeys = () => useKept('letter.keys', true);

const BUSY = 'input:not([type=radio]), textarea, select, [contenteditable], dialog, [role=dialog], [role=menu]';

/** Listens on the whole page, except while you write or something lies over the page. A key that is held down counts once. Null listens to nothing. */
export function useReviewKeys(onKey: ((key: string) => void) | null) {
  const [letters] = useLetterKeys();
  const latest = useRef(onKey);
  latest.current = onKey;
  const on = onKey !== null;
  useEffect(() => {
    if (!on) return;
    const listen = (event: KeyboardEvent) => {
      const { key, repeat, ctrlKey, metaKey, altKey, target } = event;
      if (repeat || ctrlKey || metaKey || altKey || event.defaultPrevented || (key.length === 1 && !letters)) return;
      if ((target as HTMLElement).closest?.(BUSY) || document.querySelector('dialog[open], [role=menu]')) return;
      latest.current?.(key.toLowerCase());
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, [on, letters]);
}

/** The left and right arrow go through what takes the same place on the page. */
export const useArrows = (onStep: ((by: 1 | -1) => void) | null) =>
  useReviewKeys(onStep && ((key) => (key === 'arrowright' ? onStep(1) : key === 'arrowleft' ? onStep(-1) : undefined)));

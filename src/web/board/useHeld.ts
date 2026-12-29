import { type RefObject, useEffect, useRef } from 'react';
import { usePointing } from '../shell/usePointing.ts';
import { keepOrder } from '../work.ts';
import type { Card } from './cards.ts';

/** While you point at a part of the page, or read a chat that you opened from it, nothing in it may move. The sheet of a chat goes away with its row. */
export function useStill(area: RefObject<HTMLElement | null>): boolean {
  const pointing = usePointing(area);
  return pointing || !!area.current?.querySelector('[aria-haspopup=dialog][aria-expanded=true]');
}

/**
 * While you point at the list its rows keep their place, also one that begins to need you, because a click must hit what you see.
 * A card without a row has no place to keep. It comes at once, below the others, or it would be nowhere.
 */
export function useHeld(next: Card[], hasRow: (card: Card) => boolean, list: RefObject<HTMLElement | null>): Card[] {
  const held = useStill(list);
  const last = useRef(next);
  const rows = last.current.filter(hasRow);
  const groups = new Map(rows.map(({ key, group }) => [key, group]));
  const cards = held ? keepOrder(rows, next).map((card) => ({ ...card, group: groups.get(card.key) ?? card.group })) : next;
  useEffect(() => void (last.current = cards));
  return cards;
}

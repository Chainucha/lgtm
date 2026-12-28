import { type RefObject, useEffect, useRef } from 'react';
import { usePointing } from '../shell/usePointing.ts';
import { keepOrder } from '../work.ts';
import type { Card } from './cards.ts';

/**
 * While you point at the list its rows keep their place, also one that begins to need you, because a click must hit what you see.
 * The same while you read a chat that you opened from it, because the sheet goes away with its row.
 * A card without a row has no place to keep. It comes at once, below the others, or it would be nowhere.
 */
export function useHeld(next: Card[], hasRow: (card: Card) => boolean, list: RefObject<HTMLElement | null>): Card[] {
  const pointing = usePointing(list);
  const last = useRef(next);
  const rows = last.current.filter(hasRow);
  const groups = new Map(rows.map(({ key, group }) => [key, group]));
  const held = pointing || !!list.current?.querySelector('[aria-haspopup=dialog][aria-expanded=true]');
  const cards = held ? keepOrder(rows, next).map((card) => ({ ...card, group: groups.get(card.key) ?? card.group })) : next;
  useEffect(() => void (last.current = cards));
  return cards;
}

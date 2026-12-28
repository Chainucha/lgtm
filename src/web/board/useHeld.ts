import { useEffect, useRef, useState } from 'react';
import { keepOrder } from '../work.ts';
import type { Card } from './cards.ts';

/**
 * While you point at the list its rows keep their place, also one that begins to need you, because a click must hit what you see.
 * A card without a row has no place to keep. It comes at once, below the others, or it would be nowhere.
 */
export function useHeld(next: Card[], hasRow: (card: Card) => boolean) {
  const [held, setHeld] = useState(false);
  const last = useRef(next);
  const rows = last.current.filter(hasRow);
  const groups = new Map(rows.map(({ key, group }) => [key, group]));
  const cards = held ? keepOrder(rows, next).map((card) => ({ ...card, group: groups.get(card.key) ?? card.group })) : next;
  useEffect(() => void (last.current = cards));
  return { cards, hold: { onPointerEnter: () => setHeld(true), onPointerLeave: () => setHeld(false) } };
}

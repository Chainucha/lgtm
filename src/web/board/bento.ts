import type { Card } from './cards.ts';

const AREAS = ['needs', 'working', 'waiting', 'finished', 'older'] as const;
export type Area = (typeof AREAS)[number];
/** The place of a card. Without its card it is a gap, so that nothing moves into it while you may click. */
export type Slot = { key: string; card: Card | null };
/** `large` gets most of the room. `loose` came while you pointed at the board, and has no place yet. */
export type Shown = { large: 'needs' | 'working'; areas: Record<Area, Slot[]>; loose: Card[] };

const areaOf = ({ group, mark }: Card): Area => (group === 'needsYou' ? 'needs' : group === 'working' && mark === 'waiting' ? 'waiting' : group);

/** What needs you is large. When nothing does, that is what goes on. */
export function areasOf(cards: Card[]): Shown {
  const slots = (area: Area): Slot[] => cards.filter((card) => areaOf(card) === area).map((card) => ({ key: card.key, card }));
  const areas = Object.fromEntries(AREAS.map((area) => [area, slots(area)])) as Shown['areas'];
  return { large: areas.needs.length ? 'needs' : 'working', areas, loose: [] };
}

/** While you point at the board every card keeps its place and only gets its new words. A click must hit what you see. */
export function holdAreas(shown: Shown, cards: Card[]): Shown {
  const newest = new Map(cards.map((card) => [card.key, card]));
  const known = new Set(AREAS.flatMap((area) => shown.areas[area].map(({ key }) => key)));
  // Without a card there is nothing to hit.
  if (!known.size) return areasOf(cards);
  const areas = Object.fromEntries(AREAS.map((area) => [area, shown.areas[area].map(({ key }) => ({ key, card: newest.get(key) ?? null }))])) as Shown['areas'];
  // Older work is no news.
  return { large: shown.large, areas, loose: cards.filter(({ key, group }) => !known.has(key) && group !== 'older') };
}

/** What changed that you can't see from the places, because they stand still. */
export function newsOf({ areas, loose }: Shown): string {
  const moved = AREAS.filter((area) => area !== 'needs').flatMap((area) => areas[area].flatMap(({ card }) => card ?? []));
  const needs = [...moved, ...loose].filter(({ group }) => group === 'needsYou').length;
  if (needs) return needs === 1 ? '1 more needs you. It gets its place when the mouse leaves.' : `${needs} more need you. They get their place when the mouse leaves.`;
  if (loose.length) return loose.length === 1 ? '1 is new. It gets its place when the mouse leaves.' : `${loose.length} are new. They get their place when the mouse leaves.`;
  return '';
}

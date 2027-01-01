import type { Card } from './board/cards.ts';
import { contestIn } from './work.ts';

/** Only the computer can do something about it: an answer in a terminal, or a merge by hand. */
export const isOnlyThere = ({ item, mark }: Card) => item.kind === 'session' || mark === 'merge' || (mark === 'asks' && !item.task.asks);

/** The words on the large button. Never "Try again", because that would be a yes without a look. */
export function buttonOf({ item, mark }: Card): string {
  if (item.kind === 'session') return 'Read it';
  if (mark === 'ready') return contestIn(item.task) ? 'Compare' : 'Review';
  if (mark === 'stopped') return 'See what failed';
  if (mark === 'silent' || mark === 'halfway') return 'See what happened';
  if (mark === 'asks') return item.task.asks ? 'Answer' : 'Read it';
  return 'See the task';
}

/** Something a phone can't do is not the first thing there while something else can be done. */
export function firstOf(needs: Card[], here: boolean): Card | null {
  return (here ? undefined : needs.find((card) => !isOnlyThere(card))) ?? needs[0] ?? null;
}

type Keyed = { key: string };
/** While you may be about to tap, everything keeps its place, and what is new waits behind a button. */
export function settle<T extends Keyed>(known: string[] | null, next: T[]): { shown: T[]; fresh: T[] } {
  const byKey = new Map(next.map((one) => [one.key, one]));
  const shown = (known ?? []).flatMap((key) => byKey.get(key) ?? []);
  // Without a row to tap, nothing can jump.
  if (!shown.length) return { shown: next, fresh: [] };
  const old = new Set(known);
  return { shown, fresh: next.filter(({ key }) => !old.has(key)) };
}

/** By project, the one with the most first. */
function perProject(needs: Card[]): [string, number][] {
  const counts = [...Map.groupBy(needs, ({ item }) => item.project)].map(([name, cards]): [string, number] => [name, cards.length]);
  return counts.sort((a, b) => b[1] - a[1]);
}

const LONGEST = 40;
/** Which projects need you, in one line: "shop 3, gamerank 2 and 2 more". */
export function whereWords(needs: Card[]): string {
  const all = perProject(needs).map(([name, count]) => `${name} ${count}`);
  const fits = all.findIndex((_, i) => i > 0 && all.slice(0, i + 1).join(', ').length > LONGEST);
  return fits < 0 ? all.join(', ') : `${all.slice(0, fits).join(', ')} and ${all.length - fits} more`;
}

/** The rows of a long list under their projects. The first one is in the project that is most urgent. */
export const byProject = (cards: Card[]): [string, Card[]][] => [...Map.groupBy(cards, ({ item }) => item.project)];

import type { Review } from '../api.ts';
import { byNeed, isProven } from '../words.ts';

/** One screen of a review, with one proof and one button. `yes` holds the parts that its button approves. It is null where the button only goes on, and empty where the task has no parts. */
export type Stop = { key: string; yes: string[] | null } & (
  | { shows: 'decision'; decision: string }
  | { shows: 'together'; decisions: string[] }
  | { shows: 'part'; part: string }
  | { shows: 'all' }
);

type Seen = ReadonlySet<string>;

/** A yes to these parts is the last one. */
const isLastYes = (parts: Review['parts'], yes: string[]) => parts.every(({ id, approved }) => approved || yes.includes(id));

/**
 * The way through a review: what needs your eyes, then all that is proven in one, then each high-risk part, then the yes for the rest.
 * While it is not your turn there is nothing to say yes to.
 */
export function stopsOf({ decisions, parts, yourTurn }: Pick<Review, 'decisions' | 'parts' | 'yourTurn'>): Stop[] {
  const own = (id: string): Stop => ({ key: `decision ${id}`, shows: 'decision', decision: id, yes: null });
  const proven = decisions.filter(isProven).map(({ decision }) => decision.id);
  const looks: Stop[] = [
    ...byNeed(decisions.filter((one) => !isProven(one))).map(({ decision }) => own(decision.id)),
    ...(proven.length > 1 ? [{ key: 'together', shows: 'together', decisions: proven, yes: null } as const] : proven.map(own)),
  ];
  if (!yourTurn) return looks;
  const high = parts.filter(({ risk }) => risk === 'high').map(({ id }): Stop => ({ key: `part ${id}`, shows: 'part', part: id, yes: [id] }));
  const rest = parts.filter(({ risk, approved }) => risk !== 'high' && !approved).map(({ id }) => id);
  if (high.length && !rest.length) return [...looks, ...high];
  const [only] = looks;
  if (!high.length && only && looks.length === 1) return [{ ...only, yes: rest }];
  return [...looks, ...high, { key: 'yes', shows: 'all', yes: rest }];
}

/** You are done with a stop: you looked at what it shows, or you said yes to its part. */
export function isPassed(stop: Stop, seen: Seen, parts: Review['parts']): boolean {
  switch (stop.shows) {
    case 'decision':
      return seen.has(stop.decision);
    case 'together':
      return stop.decisions.every((id) => seen.has(id));
    case 'part':
      return parts.some(({ id, approved }) => id === stop.part && approved);
    case 'all':
      return false;
  }
}

/** Where to go from here: on to what you have not passed, then back to what you left out. */
export function nextStop(stops: Stop[], from: Stop, passed: (stop: Stop) => boolean): Stop | null {
  const at = stops.findIndex(({ key }) => key === from.key);
  const [later, earlier] = [stops.slice(at + 1), stops.slice(0, at)];
  return [...later, ...earlier].find((stop) => !passed(stop)) ?? later[0] ?? null;
}

/** What the button at the thumb does. A yes is the only one that approves, and it holds the parts it approves. */
export type Act =
  | { does: 'next'; to: Stop }
  /** The yes waits for `left` stops before it. */
  | { does: 'look'; to: Stop; left: number }
  | { does: 'send' }
  | { does: 'approve'; parts: string[]; last: boolean };

/** Null when there is nowhere left to go. A yes and a change can't go together, so a change takes its place. */
export function actOf(stops: Stop[], stop: Stop, { parts, passed, hasChanges }: { parts: Review['parts']; passed: (stop: Stop) => boolean; hasChanges: boolean }): Act | null {
  if (stop.yes && hasChanges && stops.at(-1)?.key === stop.key) return { does: 'send' };
  const missed = stop.yes && stops.slice(0, stops.findIndex(({ key }) => key === stop.key)).filter((one) => !passed(one));
  if (missed?.length) return { does: 'look', to: missed[0]!, left: missed.length };
  if (stop.yes && !hasChanges && !passed(stop)) return { does: 'approve', parts: stop.yes, last: isLastYes(parts, stop.yes) };
  const to = nextStop(stops, stop, passed);
  return to && { does: 'next', to };
}

export const decisionsIn = (stop: Stop): string[] => (stop.shows === 'decision' ? [stop.decision] : stop.shows === 'together' ? stop.decisions : []);

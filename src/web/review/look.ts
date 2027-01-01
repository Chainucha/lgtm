import type { Box, Difference, Says } from '../../core/proof.ts';
import { isTime, isWorkersFile } from '../../core/shows.ts';
import type { Picture, Shown } from '../api.ts';
import { count, dayOf } from '../words.ts';

/** One look of a thing: a version of a design, a step of a flow, or a page at one time. */
export type Look = { key: string; name: string; note: string; pictures: Picture[]; says: Says | null; /** The worker made this picture, so lgtm did not see the real page. */ byWorker: boolean; failed: boolean; /** It had pictures, and none is left. Null when nobody knows since when. */ deletedAt?: number | null };

/** `page` holds the older looks that have a picture first, and "Now" as the last. Only `versions` are for choosing. `steps` stand in the order they happen. */
export type Comparison = { id: string; title: string; looks: Look[] } & ({ kind: 'versions' } | { kind: 'steps' } | { kind: 'page'; shown: Shown });

const LETTERS = 'ABCDEFGHIJ';
const IS_NEW = 'This page is new';
const PICK = /^Use version \S+, "/;
export const BEFORE = 'Before';
export const NOW = 'Now';

const lookOf = (key: string, name: string, shown: Shown): Look => ({ key, name, note: shown.note, pictures: shown.pictures, says: shown.says ?? null, byWorker: isWorkersFile(shown), failed: shown.result === 'failed',
  ...(shown.deletedAt !== undefined && { deletedAt: shown.deletedAt }) });
export const deletedText = (at: number | null) => (at === null ? 'No picture is left.' : `The pictures were deleted on ${dayOf(at)}.`);

/** What can be compared for one decision. Older evidence named a single picture, or one from before, a design too. Those are steps. */
export function comparisons(shows: Shown[]): Comparison[] {
  const designs = shows.filter(({ kind }) => kind === 'design');
  const areVersions = designs.length > 1 && !designs.some(({ name = '' }) => isTime(name));
  const steps = shows.filter(({ kind }) => kind === 'step' || (kind === 'design' && !areVersions));
  const all = shows.filter(({ kind }) => kind === 'page').map((shown): Comparison => ({
    id: `page ${shown.what}`, kind: 'page', title: shown.what, shown,
    looks: [
      ...shown.against.filter(({ looks }) => looks.length > 0).map(({ label, note, looks }): Look => ({ key: label, name: '', note, pictures: looks.map(({ picture }) => picture), says: null, byWorker: false, failed: false })),
      lookOf(NOW, '', shown),
    ],
  }));
  if (steps.length) {
    const looks = steps.map((shown, i) => lookOf(String(i + 1), (shown.name ?? shown.what).replace(/^([A-J]|\d+)\s*[:.)-]\s*/, ''), shown));
    all.push({ id: 'steps', kind: 'steps', title: looks.length > 1 ? count(looks.length, 'step') : looks[0]!.name, looks });
  }
  if (areVersions) {
    const looks = designs.map((shown, i) => lookOf(LETTERS[i] ?? String(i + 1), shown.name!.replace(/^[A-J]\s*[:.)-]\s*/, ''), shown));
    all.push({ id: 'versions', kind: 'versions', title: `${designs.length} versions`, looks });
  }
  return all;
}

/** What is different on the page now, at one width, compared with an older look. Null when lgtm could not compare them. */
export const differenceFrom = ({ against }: Shown, label: string, size: Picture['size']): Difference | null =>
  against.find((older) => older.label === label)?.looks.find(({ picture }) => picture.size === size)?.difference ?? null;

/** What lgtm saw itself, beside what the worker says. `doubt` means that the two don't fit. */
export function sawText(difference: Difference | null, says: Says | null, cutOff = false): { text: string; doubt: boolean } | null {
  if (!difference) return null;
  if (difference.kind === 'same' && difference.faint) {
    const more = cutOff ? ' A part of this page scrolls on its own, so the change can be further down.' : '';
    return { text: `lgtm sees only a very small difference in colour, which can also come from the browser.${more}`, doubt: false };
  }
  if (difference.kind === 'same') {
    if (!says?.changed) return { text: 'lgtm sees no change in the picture.', doubt: false };
    return cutOff
      ? { text: 'lgtm sees no change in the picture. A part of this page scrolls on its own, so the change can be further down.', doubt: false }
      : { text: 'The worker names a change, but lgtm sees none in the picture.', doubt: true };
  }
  const areas = 'boxes' in difference ? difference.boxes.length : 0;
  const saw = difference.kind === 'most'
    ? 'Most of the page changed, so no areas are marked.'
    : difference.kind === 'moved'
      ? areas ? `${count(areas, 'area')} changed, and the rest moved up or down.` : 'Content moved up or down. Nothing else changed.'
      : `${count(areas, 'area')} changed.`;
  return says && !says.changed ? { text: `The worker says nothing changed, but lgtm sees a change. ${saw}`, doubt: true } : { text: saw, doubt: false };
}

export const pictureOf = (look: Look, size: Picture['size']) => look.pictures.find((picture) => picture.size === size);
/** A picture at another width says more than none. */
export const pictureAt = (look: Look, size: Picture['size']) => pictureOf(look, size) ?? look.pictures[0];

/** What lgtm knows about an older look in words. */
export function olderNotes({ against }: Shown): { text: string; isNew: boolean }[] {
  return against.filter(({ note }) => note).map(({ label, note, looks }) => {
    const text = /[.!?]$/.test(note) ? note : `${note}.`;
    if (note === IS_NEW) return { text, isNew: true };
    if (looks.length) return { text: `${label}: ${text}`, isNew: false };
    return { text: `No picture ${label === 'Before' ? 'from before' : 'of the last try'}. ${text}`, isNew: false };
  });
}

export const boxesIn = (difference: Difference | null): Box[] => (difference && 'boxes' in difference ? difference.boxes : []);

const MARGIN = 6;
/** A little room around a box, so its line doesn't cover what changed. It never leaves the picture. */
export function framed({ x, y, width, height }: Box, picture: Pick<Picture, 'width' | 'height'>): Box {
  const [left, top] = [Math.max(0, x - MARGIN), Math.max(0, y - MARGIN)];
  return { x: left, y: top, width: Math.min(picture.width, x + width + MARGIN) - left, height: Math.min(picture.height, y + height + MARGIN) - top };
}

const ABOVE = 32;
const NEAR = 200;
/**
 * How far down the page a picture without all of its height begins, so that the first box is in sight.
 * Both older looks begin at the same place when they can, because then nothing moves while you flip.
 */
export function startOf(shown: Shown, label: string, size: Picture['size']): number {
  const placeOf = (one: string) => {
    const [box] = boxesIn(differenceFrom(shown, one, size));
    return box && Math.max(0, box.y - ABOVE);
  };
  const usual = placeOf(shown.against[0]?.label ?? '');
  const own = placeOf(label) ?? usual ?? 0;
  return usual !== undefined && own >= usual && own - usual <= NEAR ? usual : own;
}
export const pickText = ({ key, name }: Pick<Look, 'key' | 'name'>) => `Use version ${key}, "${name || key}". Drop the others.`;
export const UNDO = 'Undo this change. Keep the page as it was before.';
export const isPick = (text: string) => PICK.test(text) || text === UNDO;
/** The version that a comment picks, or the old look of a page that it keeps. */
export const pickedIn = ({ kind }: Comparison, text: string) => (kind === 'page' ? (text === UNDO ? BEFORE : null) : kind === 'versions' ? pickedKey(text) : null);
export const pickedKey = (text: string) => /^Use version (\S+), "/.exec(text)?.[1] ?? null;

/** Goes round: after the last version comes the first. */
export const step = (at: number, by: number, length: number) => (at + by + length) % length;

/** Two columns never show the same version. Picking the other column's version swaps the two. */
export function pickFor(side: 'left' | 'right', to: number, { left, right }: { left: number; right: number }) {
  if (side === 'left') return { left: to, right: to === right ? left : right };
  return { left: to === left ? right : left, right: to };
}

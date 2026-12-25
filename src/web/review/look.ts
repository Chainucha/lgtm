import type { Picture, Shown } from '../api.ts';

/** One picture set to compare: a version of a design, or a page before and after. */
export type Look = { key: string; name: string; note: string; pictures: Picture[] };
export type Comparison = { id: string; kind: 'versions' | 'before' | 'one'; looks: Look[]; same: boolean; title: string };

const LETTERS = 'ABCDEFGHIJ';
const PICK = /^Use version \S+, "/;

/** What can be compared for one decision: all versions of a design together, and each page with how it was before. */
export function comparisons(shows: Shown[]): Comparison[] {
  const designs = shows.filter(({ kind }) => kind === 'design');
  const all: Comparison[] = [];
  if (designs.length > 1) {
    const looks = designs.map(({ name = '', note, pictures }, i) => ({ key: LETTERS[i] ?? String(i + 1), name: name.replace(/^[A-J]\s*[:.)-]\s*/, ''), note, pictures }));
    all.push({ id: 'versions', kind: 'versions', looks, same: false, title: `${designs.length} versions` });
  }
  const single = [...shows.filter(({ kind }) => kind === 'page'), ...(designs.length === 1 ? designs : [])];
  for (const { kind, what, name, note, pictures, before } of single) {
    const [was, is] = before?.label === 'Last try' ? ['Last try', 'Now'] : ['Before', 'After'];
    const after: Look = { key: before ? is! : (name ?? what), name: '', note, pictures };
    const looks = before ? [{ key: was!, name: '', note: '', pictures: before.pictures }, after] : [after];
    all.push({ id: `${kind} ${name ?? ''} ${what}`, kind: before ? 'before' : 'one', looks, same: before?.same ?? false, title: name ?? what });
  }
  return all;
}

export const pictureOf = (look: Look, size: Picture['size']) => look.pictures.find((picture) => picture.size === size);
export const pickText = ({ key, name }: Look) => `Use version ${key}, "${name || key}". Drop the others.`;
export const UNDO = 'Undo this change. Keep the page as it was before.';
export const isPick = (text: string) => PICK.test(text) || text === UNDO;
/** The version that a comment picks, or the old look of a page that it keeps. */
export const pickedIn = ({ kind, looks }: Comparison, text: string) => (kind === 'before' ? (text === UNDO ? looks[0]!.key : null) : pickedKey(text));
export const pickedKey = (text: string) => /^Use version (\S+), "/.exec(text)?.[1] ?? null;

/** Goes round: after the last version comes the first. */
export const step = (at: number, by: number, length: number) => (at + by + length) % length;

/** Two columns never show the same version. Picking the other column's version swaps the two. */
export function pickFor(side: 'left' | 'right', to: number, { left, right }: { left: number; right: number }) {
  if (side === 'left') return { left: to, right: to === right ? left : right };
  return { left: to === left ? right : left, right: to };
}

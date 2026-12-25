/** A block, with the blocks its arrows point at. */
export type Tree<T> = { key: string; item: T; children: Tree<T>[] };
/** `beside`: below their parent, next to each other. `hanging`: stacked, on a line that comes down from the parent, in one or more columns. */
export type Form = { kind: 'beside'; widths: number[] } | { kind: 'hanging'; columns: number; rows: number };
export type Placed<T> = { key: string; item: T; form: Form | null; children: Placed<T>[] };

const PHONE = 640;
const NARROWEST = { phone: 150, wide: 190 };
/** Between blocks that stand beside each other. */
export const GAP = 12;
/** The room for the line and the arrow, left of a hanging block. */
export const INDENT = 28;

const sum = (all: number[]) => all.reduce((total, one) => total + one, 0);
const within = (room: number, count: number) => room - GAP * (count - 1);

/** The width of a tree with all its leaves side by side. */
const wideOf = <T>({ children }: Tree<T>, least: number): number => Math.max(least, sum(children.map((one) => wideOf(one, least))) + GAP * (children.length - 1));
/** The least width a tree can do with, when its blocks hang. */
function slimOf<T>({ children }: Tree<T>, least: number): number {
  const widest = Math.max(least, ...children.map((one) => slimOf(one, least)));
  return children.length > 1 ? widest + INDENT : widest;
}

function formOf<T>(children: Tree<T>[], room: number, least: number): Form {
  const free = within(room, children.length);
  const wide = children.map((one) => wideOf(one, least));
  if (sum(wide) <= free) return { kind: 'beside', widths: wide.map((one) => (one * free) / sum(wide)) };
  const slim = children.map((one) => slimOf(one, least));
  const extra = free - sum(slim);
  // The branches that would like to be wider get the room that is left.
  if (extra >= 0) return { kind: 'beside', widths: slim.map((one, i) => one + (extra * (wide[i]! - one)) / (sum(wide) - sum(slim))) };
  const fit = Math.max(1, Math.floor(room / (INDENT + Math.max(NARROWEST.wide, ...slim))));
  const rows = Math.ceil(children.length / fit);
  return { kind: 'hanging', columns: Math.ceil(children.length / rows), rows };
}

/** Blocks stand beside each other where they fit, and hang below each other where they don't. Each branch is decided on its own. */
export function place<T>(tree: Tree<T>, room: number, least = room < PHONE ? NARROWEST.phone : NARROWEST.wide): Placed<T> {
  const { key, item, children } = tree;
  if (!children.length) return { key, item, form: null, children: [] };
  const form = formOf(children, room, least);
  const roomOf = (i: number) => (form.kind === 'beside' ? form.widths[i]! : room / form.columns - INDENT);
  return { key, item, form, children: children.map((child, i) => place(child, roomOf(i), least)) };
}

/** The steps of a loop in one row, or null when they need to stand below each other. In px. */
export function rowOf(steps: number, room: number): { block: number; gap: number } | null {
  const gap = steps > 4 ? 32 : 56;
  const block = Math.min(256, (room - gap * (steps - 1)) / steps);
  return room >= 900 && block >= 130 ? { block, gap } : null;
}

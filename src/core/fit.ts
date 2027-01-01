/** Windows refuses command lines over 32,767 characters, and Claude puts the text into a longer one of its own. */
export const LONGEST_TEXT = 30_000;

/** Windows puts a sign before every quotation mark, and doubles the backslashes in front of it. */
export const lengthInCommand = (text: string) => text.length + [...text.matchAll(/\\*"/g)].reduce((sum, [found]) => sum + found.length, 0);

/** A piece of a text for an agent. One with `keeps` can be cut when the whole is too long, and that side of it stays. */
export type Piece = string | { text: string; keeps: 'start' | 'end' };

const textOf = (piece: Piece) => (typeof piece === 'string' ? piece : piece.text);
export const wholeOf = (pieces: Piece[]) => pieces.map(textOf).join('');

/** As much of the text as fits, with the note in place of the rest. Nothing when not even the note fits. */
function cutTo(text: string, keeps: 'start' | 'end', most: number, note: string): string {
  const keep = (count: number) => (keeps === 'start' ? `${text.slice(0, count)}… ${note}` : `${note} …${text.slice(text.length - count)}`);
  if (lengthInCommand(keep(0)) > most) return '';
  let [fits, tooLong] = [0, text.length];
  while (tooLong - fits > 1) {
    const middle = Math.floor((fits + tooLong) / 2);
    if (lengthInCommand(keep(middle)) <= most) fits = middle;
    else tooLong = middle;
  }
  return keep(fits);
}

/** How long each of these may be, so that together they fill the room. The short ones stay whole, and the long ones share what is left. */
function shares(lengths: number[], room: number): number[] {
  const all = lengths.map(() => 0);
  let left = room;
  const order = lengths.map((_, i) => i).sort((a, b) => lengths[a]! - lengths[b]!);
  for (const [done, i] of order.entries()) {
    all[i] = Math.min(lengths[i]!, Math.floor(left / (order.length - done)));
    left -= all[i]!;
  }
  return all;
}

/** The whole text when it fits, and otherwise the same with the long pieces cut. `note` says so there, and where the rest is. */
export function fit(pieces: Piece[], most: number, note: string): string {
  const whole = wholeOf(pieces);
  if (lengthInCommand(whole) <= most) return whole;
  const lengths = pieces.map((piece) => (typeof piece === 'string' ? 0 : lengthInCommand(piece.text)));
  const fixed = lengthInCommand(wholeOf(pieces.filter((piece) => typeof piece === 'string')));
  const may = shares(lengths, Math.max(0, most - fixed));
  return pieces.map((piece, i) => (typeof piece === 'string' || lengths[i]! <= may[i]! ? textOf(piece) : cutTo(piece.text, piece.keeps, may[i]!, note))).join('');
}

import type { NotDone, Part } from './task.ts';

const NOTHING = /^(nothing|none)\.?$/i;
const FOR_PART = /^(\d+)\s*\|\s*([\s\S]+)$/;

/**
 * Reads what a worker says it did not do: "text", "3 | why" for a part, or "nothing".
 * Null means it said nothing at all. An empty list means it said that nothing is left.
 */
export function readNotDone(lines: string[], parts: Part[]): NotDone[] | null {
  const said = lines.map((line) => line.trim()).filter(Boolean);
  if (!said.length) return null;
  return said.filter((line) => !NOTHING.test(line)).map((line) => {
    const [, number, why] = FOR_PART.exec(line) ?? [];
    const part = number && parts[Number(number) - 1];
    // A wrong number must not lose the text.
    return part ? { part: part.id, text: why! } : { text: line };
  });
}

/** The first number that names no part, or null when all of them do. */
export const wrongPart = (lines: string[], parts: Part[]): string | null =>
  lines.map((line) => FOR_PART.exec(line.trim())?.[1]).find((number) => number !== undefined && !parts[Number(number) - 1]) ?? null;

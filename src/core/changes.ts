export type FileChange = { path: string; added: number; removed: number; patch: string };

/** Splits the output of "git diff" into files. */
export function readPatch(text: string): FileChange[] {
  return text.split(/^(?=diff --git )/m).filter((part) => part.startsWith('diff --git ')).map((patch) => {
    const lines = patch.split('\n');
    const start = lines.findIndex((line) => line.startsWith('@@'));
    const body = start < 0 ? [] : lines.slice(start);
    const count = (sign: string) => body.filter((line) => line.startsWith(sign)).length;
    return { path: / b\/(.*)$/.exec(lines[0]!)?.[1] ?? '?', added: count('+'), removed: count('-'), patch };
  });
}

/** The added and removed lines of a change, without their sign. */
export const changedLines = (patch: string): string[] =>
  patch.slice(Math.max(0, patch.search(/^@@/m))).split('\n').filter((line) => /^[+-]/.test(line)).map((line) => line.slice(1));

/** The lines of the old file that a change removes, or that new lines are put in front of. */
function touchedLines(patch: string): Set<number> {
  const touched = new Set<number>();
  let line: number | null = null;
  for (const text of patch.split('\n')) {
    const start = /^@@ -(\d+)/.exec(text);
    if (start) line = Number(start[1]);
    else if (line === null) continue;
    else if (text.startsWith('+')) touched.add(line);
    else if (text.startsWith('-')) touched.add(line++);
    else line++;
  }
  return touched;
}

/** Files where two tasks change the same lines, so merging both will need care. */
export function sameLines(one: FileChange[], other: FileChange[]): string[] {
  return one.flatMap(({ path, patch }) => {
    const match = other.find((file) => file.path === path);
    if (!match) return [];
    const lines = touchedLines(match.patch);
    return [...touchedLines(patch)].some((line) => lines.has(line)) ? [path] : [];
  });
}

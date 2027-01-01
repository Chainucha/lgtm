/**
 * What the output of a check says went wrong, small enough to keep with every round. `count` is how many lines name an error.
 * `kinds` has a short mark for each different one of them, in the order of the alphabet.
 */
export type ErrorLines = { count: number; kinds: string[] };

/** With more than this the rest of the kinds is left out, and only the count tells more. */
const MOST_KINDS = 200;
/** A line of packed code can be a megabyte long. */
const LONGEST_LINE = 1_000;
/** So many count when no line names an error. */
const LAST_LINES = 40;

const ERROR = /error|fail|exception|fatal|panic|cannot|can['’]t|undefined|unexpected|expected|not (?:found|defined|assignable)|[✗✖×]/i;
const WARNING = /warn/i;
/** What passed, and the calls that led to an error. Their text can hold any word. */
const NO_ERROR = /^(?:[✓✔√]|PASS\b|ok\b|at\s)/;
/** "Found 12 errors in 3 files" and "Tests 3 failed | 9 passed" say nothing that the count does not say. */
const TOTAL = /^Found <n> errors?\b/i;
const WORDS_OF_TOTALS = /<n>|\b(?:found|total|errors?|problems?|failures?|failed|failing|warnings?|passed|passing|skipped|pending|todo|tests?|test files?|test suites?|suites?|files?|of|in|and|with|potentially fixable|the|fix|option)\b|[^\p{L}\p{N}<>]/giu;
const isTotal = (line: string) => TOTAL.test(line) || (line.includes('<n>') && !line.replace(WORDS_OF_TOTALS, ''));
/** The last error of many has another word than two of them. */
const inSingular = (line: string) => line.replace(/(<n> (?:\w+ )?(?:error|problem|failure|warning|test|file))s\b/gi, '$1');

/** A message without what differs between two runs of the same failure: colours, temporary folders, ids, numbers, times and ports. A percentage stays, because it tells how far a check like the coverage got. */
export const plainMessage = (text: string): string =>
  text
    .replace(/\u001B\[[\d;]*[A-Za-z]/g, '')
    .replace(/(?:[a-z]:)?[\\/][^\s"'`()]*?(?:[\\/](?:temp|tmp)|var[\\/]folders)[\\/][^\s"'`():]*/gi, '<temp>')
    .replace(/[\\/]tmp[\\/][^\s"'`():]*/gi, '<temp>')
    .replace(/\b(?=[a-f]*\d)[0-9a-f]{7,}(?:-[0-9a-f]{4,})*\b/gi, '<id>')
    // The name of a log file has other signs between the numbers.
    .replace(/\d{4}-\d\d-\d\dT[\d:._-]+Z?/g, '<time>')
    .replace(/(?<![A-Za-z_\d])\d+(?:[.,:]\d+)*(?![\d.,]*\s?%)(?:\s*(?:ms|s|min|m)\b)?/g, '<n>')
    .replace(/\s+/g, ' ')
    .trim();

/** Only tells lines of one task apart, so a short number is enough. It is FNV-1a, because the page loads this file too and has no hash of Node. */
function markOf(text: string): string {
  let mark = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) mark = Math.imul(mark ^ text.charCodeAt(i), 0x01000193);
  return (mark >>> 0).toString(36);
}

/** When no line names an error, the warnings count, and without those the end of the output. */
export function errorLinesOf(output: string): ErrorLines {
  const lines = output.split(/\r?\n/).filter((line) => line.trim()).map((line) => line.slice(0, LONGEST_LINE));
  const naming = (words: RegExp) => lines.filter((line) => words.test(line)).map(plainMessage).filter((line) => !NO_ERROR.test(line) && !isTotal(line)).map(inSingular);
  const errors = naming(ERROR);
  const warnings = errors.length ? [] : naming(WARNING);
  const all = errors.length ? errors : warnings.length ? warnings : lines.slice(-LAST_LINES).map(plainMessage);
  return { count: all.length, kinds: [...new Set(all.map(markOf))].sort().slice(0, MOST_KINDS) };
}

export const isSameError = (one: ErrorLines, other: ErrorLines): boolean => one.count === other.count && one.kinds.join() === other.kinds.join();

/** Fewer lines, and none of a new kind. */
export const isLessError = (before: ErrorLines, now: ErrorLines): boolean =>
  now.count < before.count && (before.kinds.length === MOST_KINDS || now.kinds.every((kind) => before.kinds.includes(kind)));

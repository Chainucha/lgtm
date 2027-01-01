const FENCE = /^\s*(?:(?:[-*+]|\d+[.)])\s+)*(`{3,}(?!.*`)|~{3,})/;
const QUOTE = /^\s*(?:(?:[-*+]|\d+[.)])\s+)*>/;
const INDENTED = /^(?: {4}|\t)/;

/** A message without its quotes and code blocks. An agent can show a line there that lgtm reads, such as "MET: 2 | x", and not mean it. */
export function ownWords(text: string): string {
  let fence: string | undefined;
  let before: 'blank' | 'code' | 'text' = 'blank';
  let inList = false;
  return text.split('\n').map((line) => {
    if (fence !== undefined) {
      const end = line.trim();
      // Any longer row of the same sign ends it too. One that never ends goes on to the end of the message.
      if (end.length >= fence.length && end === fence[0]!.repeat(end.length)) fence = undefined;
      return '';
    }
    if (!line.trim()) {
      if (before === 'text') before = 'blank';
      return line;
    }
    fence = FENCE.exec(line)?.[1];
    if (fence !== undefined || QUOTE.test(line)) return '';
    // In a list such a line only belongs to the point above it.
    if (INDENTED.test(line) && before !== 'text' && !inList) {
      before = 'code';
      return '';
    }
    if (/^\s*(?:[-*+]|\d+[.)])\s/.test(line)) inList = true;
    else if (!/^\s/.test(line)) inList = false;
    before = 'text';
    return line;
  }).join('\n');
}

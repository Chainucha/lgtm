/** `unread` means the words are there, but lgtm can't tell what they are about. A task must not go on as if nothing was said. */
export type FixFirst = { list: string[]; unread: boolean };

const ITEM = String.raw`(?:[-+•*]|\d+[.)])\s+`;
/** Agents write the line as they like: in a list, with a number or a box, in bold, or as a heading above a list. */
const HEAD = new RegExp(String.raw`^[\s>#*_\x60]*(?:${ITEM})*(?:\[[ x]\]\s*)?[*_\x60]*FIX FIRST[*_\x60]*\s*(?:[:–—-]|$)(.*)$`, 'i');
const IN_LIST = new RegExp(String.raw`^[\s>]*${ITEM}(?:\[[ x]\]\s*)?(.+)$`, 'i');
/** An agent may fill in the line to say that it found nothing. */
const NOTHING = /^\(?(nothing|none|n\/a)( (found|needed|to fix))?( first| before (the merge|the task goes on))?[).]*$/i;

const plain = (text: string) => text.trim().replace(/^\*+\s*|\s*\*+$/g, '').trim();

/** What stands below a heading: a list, or else the next line. */
function below(lines: string[]): string[] {
  const from = lines.findIndex((line) => line.trim());
  if (from < 0 || HEAD.test(lines[from]!)) return [];
  const rest = lines.slice(from);
  const items: string[] = [];
  for (const line of rest) {
    const item = HEAD.test(line) ? undefined : IN_LIST.exec(line)?.[1];
    if (item) items.push(plain(item));
    // A longer point can go on in the next line, and a list can have empty lines in it.
    else if (line.trim() && (!/^\s/.test(line) || !items.length)) break;
  }
  return items.length ? items : [plain(rest[0]!)];
}

export function readFixFirst(text: string): FixFirst {
  const lines = text.split(/\r?\n/);
  const said = lines.flatMap((line, i): string[][] => {
    const head = HEAD.exec(line);
    if (!head) return [];
    const own = plain(head[1]!);
    return [own ? [own] : below(lines.slice(i + 1))];
  });
  const list = said.flat().filter((one) => one && !NOTHING.test(one));
  return { list, unread: !list.length && (said.length ? said.some((one) => !one.length) : /\bFIX FIRST\b/.test(text)) };
}

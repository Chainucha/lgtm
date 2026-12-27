/**
 * `unread` means the words are there, but lgtm can't tell what they are about. A task must not go on as if nothing was said.
 * `more` means that text stands beside the points that may be another one.
 */
export type FixFirst = { list: string[]; unread: boolean; more: boolean };

const ITEM = String.raw`(?:[-+•*]|\d+[.)])\s+`;
/** Agents write the line as they like: in a list, with a number or a box, in bold, or as a heading above a list. */
const HEAD = new RegExp(String.raw`^[\s>#*_\x60]*(?:${ITEM})*(?:\[[ x]\]\s*)?[*_\x60]*FIX FIRST[*_\x60]*\s*(?:[:–—-]|$)(.*)$`, 'i');
const IN_LIST = new RegExp(String.raw`^[\s>]*${ITEM}(?:\[[ x]\]\s*)?(.+)$`, 'i');
/** An agent may fill in the line to say that it found nothing. */
const NOTHING = /^\(?(nothing|none|n\/a)( (found|needed|to fix))?( first| before (the merge|the task goes on))?[).]*$/i;

const plain = (text: string) => text.trim().replace(/^\*+\s*|\s*\*+$/g, '').trim();

type Read = { items: string[]; more: boolean };
/** Text right below a point can belong to it, or be another one. */
const goesOn = (line: string | undefined) => !!line?.trim() && !HEAD.test(line) && !/^\s*(```|~~~)/.test(line);

/** What stands below a heading: a list, or else the next line. */
function below(lines: string[]): Read {
  const from = lines.findIndex((line) => line.trim());
  if (from < 0 || HEAD.test(lines[from]!)) return { items: [], more: false };
  const rest = lines.slice(from);
  const items: string[] = [];
  for (const [i, line] of rest.entries()) {
    const item = HEAD.test(line) ? undefined : IN_LIST.exec(line)?.[1];
    if (item) items.push(plain(item));
    else if (!items.length) return { items: [plain(line)], more: rest.slice(1).some(goesOn) };
    // A longer point can go on in the next line, and a list can have empty lines in it.
    else if (line.trim() && !/^\s/.test(line)) {
      const next = new RegExp(String.raw`^[\s>#*]*${items.length + 1}[.)]\s`);
      return { items, more: (goesOn(line) && !!rest[i - 1]?.trim()) || rest.slice(i).some((later) => next.test(later)) };
    }
  }
  return { items, more: false };
}

export function readFixFirst(text: string): FixFirst {
  const lines = text.split(/\r?\n/);
  const said = lines.flatMap((line, i): Read[] => {
    const head = HEAD.exec(line);
    if (!head) return [];
    const own = plain(head[1]!);
    return [own ? { items: [own], more: goesOn(lines[i + 1]) } : below(lines.slice(i + 1))];
  });
  const list = said.flatMap(({ items }) => items).filter((one) => one && !NOTHING.test(one));
  const unread = !list.length && (said.length ? said.some(({ items }) => !items.length) : /\bFIX FIRST\b/.test(text));
  return { list, unread, more: list.length > 0 && said.some(({ more }) => more) };
}

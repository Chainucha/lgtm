import type { Says, Shows } from './proof.ts';
import type { Decision } from './task.ts';

const PATH = /^\/(?!\/)/;
const LOCAL = /^http:\/\/(localhost|127\.0\.0\.1|[\w.-]+\.localhost)(:\d+)?(\/|$)/i;
const FILE = /\.(html?|png|jpe?g|webp)$/i;
const isPlace = (where: string) => PATH.test(where) || LOCAL.test(where) || (FILE.test(where) && !where.includes(':'));
/** Such a name only tells the time of a picture, so it is not a version to choose. A letter or number may stand before it. "After dark" is a real name. */
const TIME_NAME = /^([A-Z]|\d+)?\s*[:.)-]?\s*(before|after|old|now)(\s+(the\s+)?(changes?|look|page|version))?\s*($|[:.,;(]|\s-)/i;
export const isTime = (name: string) => TIME_NAME.test(name);
/** "Nothing changed except the button" names a change. */
const UNCHANGED = /^nothing (has )?changed\b(?!,?\s+but\b)(?![^.;]*\b(except|besides|apart from|other than)\b)/i;

export const SHOWS_FORMS = [
  '1 | test | exact title of the test',
  '2 | page | /path | what is different now, and where to look',
  '3 | step | 1: name | /path or file | what is different now, and where to look',
  '4 | design | A: name | /path or file | what sets this version apart',
];
export const SAYS_RULE = 'For each picture, write one sentence on what is different now, and where to look. If nothing changed, start it with "Nothing changed".';

/** Whether the worker made this picture or file itself, so lgtm did not see the real page. */
export const isWorkersFile = ({ kind, what }: Pick<Shows, 'kind' | 'what'>) => kind !== 'test' && !PATH.test(what) && !LOCAL.test(what);

const readSays = (text: string): Says | null => (text ? { changed: !UNCHANGED.test(text), text } : null);

function readOne(line: string, decisions: Decision[]): { shows?: Shows; problem?: string } {
  const [number = '', kind = '', ...rest] = line.split('|').map((part) => part.trim());
  const decision = /^\d+$/.test(number) ? decisions[Number(number) - 1] : undefined;
  const wrong = { problem: `"${line.trim()}" can't be read. Write one of these, with a number from 1 to ${decisions.length}:\n${SHOWS_FORMS.join('\n')}` };
  if (!decision) return wrong;
  const about = { decision: decision.id };
  const lacksSays = (shows: Shows) => ({ shows, problem: `"${line.trim()}" does not say what changed. ${SAYS_RULE}` });

  switch (kind.toLowerCase()) {
    case 'test': {
      const what = rest.join(' | ');
      return what ? { shows: { ...about, kind: 'test', what } } : wrong;
    }
    case 'page': {
      const [what = '', ...words] = rest;
      if (!PATH.test(what)) return wrong;
      const says = readSays(words.join(' | '));
      return says ? { shows: { ...about, kind: 'page', what, says } } : lacksSays({ ...about, kind: 'page', what });
    }
    case 'step':
    case 'design': {
      const [name = '', what = '', ...words] = rest;
      if (!name || !isPlace(what)) return wrong;
      const shows: Shows = { ...about, kind: kind.toLowerCase() as 'step' | 'design', what, name };
      const says = readSays(words.join(' | '));
      return says ? { shows: { ...shows, says } } : lacksSays(shows);
    }
    default:
      return wrong;
  }
}

/** Reads what a worker points at. The number is the decision's place in the list. `shows` holds all that can be used, also when something about it is a problem. */
export function readShows(lines: string[], decisions: Decision[]): { shows: Shows[]; problems: string[] } {
  const read = lines.map((line) => readOne(line, decisions));
  const all = read.flatMap((one) => one.shows ?? []);
  const isAgain = (one: Shows, i: number) => one.kind === 'page' && all.findIndex(({ kind, decision, what }) => kind === 'page' && decision === one.decision && what === one.what) < i;
  const shows = all.filter((one, i) => !isAgain(one, i));
  const problems = [
    ...read.flatMap(({ problem }) => problem ?? []),
    ...all.filter(isAgain).map(({ what }) => `The page ${what} stands there twice for one decision. Name it once, and say all that changed in that sentence.`),
  ];
  const designs = shows.filter(({ kind }) => kind === 'design');
  for (const { name, decision } of designs) {
    if (isTime(name!)) problems.push(`"${name}" is not a version to choose. Name the page with "page", and lgtm takes the picture from before by itself. For a picture file use "step".`);
    else if (designs.filter((other) => other.decision === decision).length === 1) problems.push(`"${name}" is the only design for its decision, so there is nothing to choose. Use "page" for a page of the site, or "step" for a file or one moment of a flow.`);
  }
  return { shows, problems };
}

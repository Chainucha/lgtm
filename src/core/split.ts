import type { Answer } from './answer.ts';
import { databaseParts } from './parts.ts';
import type { Part, Risk } from './task.ts';

export const MOST_AGENTS = 5;

/** What two or more parts share: a name, a signature or the shape of data that one makes and another uses. */
export type Share = { parts: string[]; what: string };
/** What the plan says about the files of each part, by the id of the part. `problem` says why nothing may be split after it. */
export type PlannedFiles = { files: Record<string, string[]>; shares: Share[]; problem?: string };

/** The parts of one agent, and all files that the plan lets it change. */
export type Group = { parts: string[]; files: string[] };
export type Split = { groups: Group[] } | { why: string };

const SHORT = 100;
const cantRead = (line: string) => `lgtm can't read "${line.slice(0, SHORT)}"`;

/** Words that stand where a path belongs and name none. */
const NO_PATH = /^(?:-+|none|nothing|unknown|tbd|n\/a|\?+)$/i;

/** A full stop ends the sentence, and Windows drops it from a name anyway. The one of "." and "src/." belongs to the path. */
const withoutStop = (text: string) => text.replace(/(?<=[^.\\/])\.$/, '');

/** One path as the plan names it, or null when it can't be one in the project. A pattern stands for the folder that it is about, and "" for the whole project. */
function readPath(piece: string): string | null {
  const quoted = /^(["'`])(.+)\1(?:\s+\([^)]*\))?$/.exec(piece);
  const text = withoutStop(quoted ? quoted[2]!.trim() : piece.replace(/\s+\([^)]*\)$/, '').replace(/[`"']/g, ''));
  if (!text || (!quoted && /\s/.test(text)) || /[:{}<>|]/.test(text) || /^[\\/~]/.test(text)) return null;
  const isFolder = /[\\/]$/.test(text);
  const names = text.split(/[\\/]+/).filter((name) => name && name !== '.');
  if (names.includes('..')) return null;
  const pattern = names.findIndex((name) => /[*?]/.test(name));
  const own = pattern < 0 ? names : names.slice(0, pattern);
  return own.length ? `${own.join('/')}${isFolder || pattern >= 0 ? '/' : ''}` : '';
}

const numbersIn = (text: string): number[] | null => {
  const words = text.replace(/[*`]/g, '').split(/[\s,&]+/).filter((word) => word && !/^(?:and|parts?)$/i.test(word));
  const numbers = words.map((word) => Number(/^p?(\d+)$/i.exec(word)?.[1] ?? 0));
  return numbers.length && numbers.every(Boolean) ? [...new Set(numbers)] : null;
};

/** What stands before and after the first "|". */
const halvesOf = (line: string): [string, string] => {
  const at = line.indexOf('|');
  return at < 0 ? ['', ''] : [line.slice(0, at), line.slice(at + 1).trim()];
};

/**
 * Reads what stands after each "FILES:" and "SHARES:" of a plan. `parts` are those of the task, because the numbers mean these.
 * A wrong guess here puts two agents on the same file, so anything that is not clear becomes a `problem`.
 */
export function readPlannedFiles(files: string[], shares: string[], parts: Pick<Part, 'id'>[]): PlannedFiles {
  const read: PlannedFiles = { files: {}, shares: [] };
  const idsIn = (text: string) => {
    const ids = numbersIn(text)?.map((number) => parts[number - 1]?.id);
    return ids?.every((id) => id !== undefined) ? ids : null;
  };
  const stop = (problem: string): PlannedFiles => ({ ...read, problem });
  if (!files.length) return stop('The plan does not say which files each part changes');
  for (const line of files) {
    const [numbers, names] = halvesOf(line);
    const ids = idsIn(numbers);
    const pieces = names.split(/[,;]/).map((one) => withoutStop(one.trim())).filter(Boolean);
    const named = pieces.filter((one) => !NO_PATH.test(one));
    const paths = named.map(readPath);
    // "unknown" beside a path means that the plan does not know all files of the part.
    const isMixed = (named.length > 0 && named.length < pieces.length) || ids?.some((id) => read.files[id] && !read.files[id].length !== !named.length);
    if (!ids || isMixed || !paths.every((path) => path !== null)) return stop(cantRead(`FILES: ${line}`));
    for (const id of ids) read.files[id] = [...new Set([...(read.files[id] ?? []), ...paths])];
  }
  if (!shares.length) return stop('The plan does not say what its parts share');
  for (const line of shares) {
    if (/^(?:nothing|none)\W*$/i.test(line)) continue;
    const [numbers, what] = halvesOf(line);
    const ids = idsIn(numbers);
    if (!ids || ids.length < 2 || !what) return stop(cantRead(`SHARES: ${line}`));
    read.shares.push({ parts: ids, what });
  }
  return read;
}

/** What a plan says about its files, read from its lines. Parts that lgtm can't read, or whose numbers it can't, may change anything or wait for anything. `known` means that the task had its parts before this plan. */
export function plannedIn({ files, shares, parts: own, unread, unclear }: Pick<Answer, 'files' | 'shares' | 'parts' | 'unread' | 'unclear'>, parts: Part[], known: boolean): PlannedFiles {
  const read = readPlannedFiles(files, shares, parts);
  const odd = known ? undefined : (unread[0] ?? unclear[0]);
  const lost = known ? undefined : own.find(({ after = [] }, i) => after.some((id) => !own.slice(0, i).some((part) => part.id === id)));
  const database = databaseParts({ parts: own, unread })[0];
  const problem = odd !== undefined ? cantRead(odd) : lost ? `"${lost.name}" waits for a part that does not come before it`
    : database && !parts.some(({ changesDatabase }) => changesDatabase) ? `"${database.name}" in the plan changes the database, and only one agent may do that` : read.problem;
  return { ...read, ...(problem !== undefined && { problem }) };
}

/** Git on Windows takes `Src\A.ts` and `src/a.ts` for one file, so two agents on them would clash. */
const keyOf = (path: string) => path.replaceAll('\\', '/').replace(/\/$/, '').toLowerCase().normalize('NFC');
/** Whether a path is this one or lies in it. */
const holds = (folder: string, path: string) => {
  const [a, b] = [keyOf(folder), keyOf(path)];
  return a === '' || a === b || b.startsWith(`${a}/`);
};
const meets = (a: string, b: string) => holds(a, b) || holds(b, a);

/** The changed files that no path of these lists holds. */
export const outsideOf = (changed: string[], lists: string[]): string[] => changed.filter((file) => !lists.some((path) => holds(path, file)));

/** Every other part under the same folder is built, tested or installed with one of these. */
const SHARED = new RegExp(String.raw`^(?:${[
  String.raw`package(?:-lock)?\.json`, String.raw`npm-shrinkwrap\.json`, String.raw`pnpm-(?:lock|workspace)\.yaml`, String.raw`yarn\.lock`, String.raw`bun\.lockb?`, String.raw`deno\.(?:jsonc?|lock)`,
  String.raw`\.(?:npm|yarn)rc(?:\.yml)?`, String.raw`[tj]sconfig[\w.-]*\.json`, String.raw`[\w.-]+\.config\.[cm]?[jt]s(?:on)?`, String.raw`\.(?:eslint|prettier|babel|stylelint)rc[\w.]*`, String.raw`biome\.jsonc?`,
  String.raw`(?:turbo|nx|lerna|vercel)\.json`, String.raw`\.env[\w.-]*`, String.raw`requirements[\w.-]*\.txt`, String.raw`pyproject\.toml`, String.raw`(?:poetry|uv|composer|cargo|gemfile|pipfile|pubspec)\.lock`,
  'pipfile', 'gemfile', String.raw`cargo\.toml`, String.raw`go\.(?:mod|sum|work)`, String.raw`composer\.json`, String.raw`pubspec\.yaml`, String.raw`[\w.-]+\.(?:csproj|sln)`, String.raw`directory\.(?:build|packages)\.props`,
  String.raw`pom\.xml`, String.raw`(?:build|settings)\.gradle(?:\.kts)?`,
].join('|')})$`, 'i');
const isShared = (path: string) => !path.endsWith('/') && SHARED.test(path.split('/').at(-1)!);
const folderOf = (path: string) => path.split('/').slice(0, -1).join('/');

const LIST = new Intl.ListFormat('en-GB');
const namesOf = (numbers: number[]) => `${numbers.length === 1 ? 'part' : 'parts'} ${LIST.format(numbers.map(String))}`;
const sentence = (text: string) => `${text[0]!.toUpperCase()}${text.slice(1)}`;
const MOST_REASONS = 3;

/** A folder can hold much more than one file. Without a dot in its name a path counts as one. */
const isFolder = (path: string) => path === '' || path.endsWith('/') || !path.split('/').at(-1)!.includes('.');
const weightOf = ({ files }: Group) => files.reduce((sum, path) => sum + (isFolder(path) ? 3 : 1), 0);

const MOST_TINY_FILES = 2;

/** Joins two groups, and keeps the parts in their order. */
function joined(groups: Group[], one: Group, other: Group, order: string[]): Group[] {
  const both = { parts: [...one.parts, ...other.parts].sort((a, b) => order.indexOf(a) - order.indexOf(b)), files: [...new Set([...one.files, ...other.files])] };
  return groups.flatMap((group) => (group === other ? [] : group === one ? [both] : [group])).sort((a, b) => order.indexOf(a.parts[0]!) - order.indexOf(b.parts[0]!));
}
/** With several of one size, the first of them. */
const smallest = (groups: Group[]) => groups.reduce((least, group) => (weightOf(group) < weightOf(least) ? group : least));

export const NO_CHECKS = 'The project has no checks, so nothing would show whether the joined work fits together';

type Asked = { parts: Pick<Part, 'id' | 'name' | 'risk' | 'changesDatabase' | 'after'>[]; planned: PlannedFiles | undefined; most: number; hasChecks: boolean };

/** Whether several agents can do the parts at the same time, and who gets which. Otherwise why one agent does them all. */
export function splitOf({ parts, planned, most, hasChecks }: Asked): Split {
  if (parts.length < 2) return { why: parts.length ? 'The work has only one part' : 'The plan named no parts' };
  if (!hasChecks) return { why: NO_CHECKS };
  const database = parts.find(({ changesDatabase }) => changesDatabase);
  if (database) return { why: `"${database.name}" changes the database, and only one agent may do that` };
  if (!planned) return { why: 'The plan does not say which files each part changes' };
  if (planned.problem) return { why: planned.problem };
  const filesOf = (id: string) => planned.files[id] ?? [];
  const nameless = parts.find(({ id }) => !filesOf(id).length);
  if (nameless) return { why: `The plan names no files for "${nameless.name}"` };

  const order = parts.map(({ id }) => id);
  const numberOf = (id: string) => order.indexOf(id) + 1;
  let groups: Group[] = parts.map(({ id }) => ({ parts: [id], files: filesOf(id) }));
  const reasons: string[] = [];
  const join = (a: string, b: string, why: string) => {
    const [one, other] = [a, b].map((id) => groups.find((group) => group.parts.includes(id)));
    if (!one || !other || one === other) return;
    groups = joined(groups, one, other, order);
    reasons.push(why);
  };
  for (const { id, after = [] } of parts) for (const first of after) join(first, id, `${namesOf([numberOf(id)])} waits for ${namesOf([numberOf(first)])}`);
  parts.forEach(({ id }, i) => {
    for (const { id: other } of parts.slice(i + 1)) {
      const path = filesOf(id).find((one) => filesOf(other).some((two) => meets(one, two)));
      if (path !== undefined) join(id, other, `${namesOf([i + 1, numberOf(other)])} both change ${path || 'the whole project'}`);
    }
  });
  for (const { parts: [first, ...others], what } of planned.shares) for (const other of others) join(first!, other, `${namesOf([numberOf(first!), numberOf(other)])} share ${what}`);
  if (groups.length === 1) return { why: `The parts belong together: ${reasons.slice(0, MOST_REASONS).join('; ')}${reasons.length > MOST_REASONS ? '; and more' : ''}` };

  for (const group of groups) {
    const path = group.files.find((one) => isShared(one) && groups.some((other) => other !== group && other.files.some((two) => holds(folderOf(one), two))));
    if (path !== undefined) return { why: `${path} holds packages or settings that the other parts need too` };
  }

  const riskOf = (id: string): Risk => parts.find((part) => part.id === id)!.risk;
  const isTiny = (group: Group) => group.parts.every((id) => riskOf(id) === 'low') && group.files.length <= MOST_TINY_FILES && !group.files.some(isFolder);
  const tiny = groups.filter(isTiny);
  if (groups.length - tiny.length < 2) return { why: `${tiny.length === groups.length ? 'All groups of parts are' : sentence(LIST.format(tiny.map((group) => namesOf(group.parts.map(numberOf))))) + (tiny.length === 1 && tiny[0]!.parts.length === 1 ? ' is' : ' are')} too small to be worth a copy of the project and an agent` };
  for (const group of tiny) groups = joined(groups, smallest(groups.filter((other) => other !== group && !tiny.includes(other))), group, order);
  while (groups.length > most) {
    const one = smallest(groups);
    groups = joined(groups, one, smallest(groups.filter((group) => group !== one)), order);
  }
  return { groups };
}

type PlanLines = Pick<Answer, 'parts' | 'unread' | 'unclear'>;
/** Why no split can come, whatever files the plan names for these parts, or null when one still can. `lines` is what the plan says about its parts, when there is one, and `known` is as in `plannedIn`. */
export function neverSplit(parts: Part[], hasChecks: boolean, lines: PlanLines = { parts: [], unread: [], unclear: [] }, known = true): string | null {
  const apart = { ...lines, files: parts.map((_, i) => `${i + 1} | ${i + 1}/`), shares: ['nothing'] };
  const split = splitOf({ parts, planned: plannedIn(apart, parts, known), most: MOST_AGENTS, hasChecks });
  return 'why' in split ? split.why : null;
}

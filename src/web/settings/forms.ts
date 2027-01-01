import type { How, Then } from '../../core/landing.ts';
import { SUGGESTED_LIMIT } from '../../core/weigh.ts';
import type { Problem, ProjectFile, Settings } from '../../server/settings.ts';

/** In million tokens. A limit that is off has no number. */
export type TokenLimitText = { on: boolean; millions: string };
/** What the page suggests when you turn the limit on. */
export const FIRST_LIMIT: TokenLimitText = { on: true, millions: String(SUGGESTED_LIMIT / 1_000_000) };
export const NO_LIMIT: TokenLimitText = { on: false, millions: '' };

/** What stands in the fields. A number is text while you type it. */
export type SettingsText = Pick<Settings, 'team' | 'merge' | 'pull_request' | 'env_files'> & { agents_at_once: string; /** One on each line. */ models: string; /** In thousands of tokens. */ compact_at: string; token_limit: TokenLimitText; open_tasks_per_project: string; silent_minutes: string; wiki: string; lessons_after: string; tailscale: boolean };
export type CheckText = { name: string; run: string; minutes: string; once: boolean };
export type ScriptText = NonNullable<ProjectFile['scripts']>[number];
/** `files` has one on each line. */
export type RiskyText = { name: string; files: string; lines: string; database: boolean };
/** A site that is off keeps its text until you save. */
export type SiteText = { on: boolean; run: string; address: string };
/** Empty where the project has no value of its own, so the one under General counts. */
type OwnText = { team: string; merge: Settings['merge'] | ''; pull_request: { then: Then | ''; how: How | '' }; env_files: Settings['env_files'] | ''; open_tasks_per_project: string; silent_minutes: string };
export type ProjectText = OwnText & Pick<ProjectFile, 'name' | 'folder'> & { checks: CheckText[]; site: SiteText; scripts: ScriptText[]; risky: RiskyText[] };

export type Option = { name: string; text: string; danger?: string };
const LIVE = 'This can put your site live.';
/** What happens after your yes. A new way needs only its line here. */
export const MERGE: Record<Settings['merge'], Option> = {
  lgtm: { name: 'Merge on this computer', text: "After your yes, lgtm tests the work with the branch it started from, and merges it there on this computer. It doesn't push." },
  push: { name: 'Merge here and push to origin', text: 'After your yes, lgtm tests the work with the newest main, merges it here and pushes main to origin. Commits on your main that origin does not have go along.', danger: LIVE },
  'pull-request': { name: 'Pull request on GitHub', text: 'After your yes, lgtm tests the work with main at origin, pushes the branch and opens a pull request. It needs the program gh, signed in to GitHub.' },
  branch: { name: 'Push the branch only', text: 'After your yes, lgtm tests the work with main at origin and pushes the branch. You merge it there, on any host. The task stays under Needs you until the work is in main at origin.' },
  hand: { name: 'By hand', text: 'After your yes, lgtm does nothing more. You merge the branch.' },
};
/** What ends the task once its pull request is open. */
export const THEN: Record<Then, Option> = {
  you: { name: 'You merge it on GitHub', text: 'The task stays under Needs you until you merged or closed it.' },
  checks: { name: 'lgtm merges it when its checks are green', text: 'lgtm looks every 30 seconds. A failed check sends the work back. When a review is needed or GitHub runs no checks, lgtm asks you.', danger: LIVE },
  open: { name: 'The task is done when it is open', text: 'lgtm does not look at it any more. A task that waits for this one then starts without its work.' },
};
export const HOW: Record<How, Option> = {
  merge: { name: 'Merge commit', text: 'Every commit stays, with one more that joins them to main.' },
  squash: { name: 'Squash', text: 'All commits of the task become one.' },
  rebase: { name: 'Rebase', text: 'Every commit stays and is put on top of main, without one that joins them.' },
};
export const ENV_FILES: Record<Settings['env_files'], Option> = {
  leave: { name: 'Leave them out', text: 'A copy of the project gets no .env files. This is the safe choice.' },
  copy: { name: 'Copy them', text: 'A copy of the project gets the .env files of the project.', danger: 'A copy may then use the real database.' },
};

/** The first way for a project: it has no value of its own. */
export const sameAsGeneral = <T extends string>(options: Record<T, Option>, general: T): Record<T | '', Option> => {
  const { name, danger } = options[general];
  return { '': { name: `Same as General: ${name}`, text: 'It changes along when you change General.', ...(danger && { danger }) }, ...options } as Record<T | '', Option>;
};

export const NEW_CHECK: CheckText = { name: '', run: '', minutes: '10', once: false };
export const NEW_SCRIPT: ScriptText = { name: '', run: '', for: '' };
export const NEW_RISKY: RiskyText = { name: '', files: '', lines: '', database: false };

export const settingsText = ({ agents_at_once, models, compact_at, token_limit, open_tasks_per_project, silent_minutes, wiki, lessons_after, tailscale, team, merge, pull_request, env_files }: Settings): SettingsText => ({
  team, merge, pull_request, env_files,
  agents_at_once: String(agents_at_once),
  models: models.join('\n'),
  compact_at: compact_at === undefined ? '' : String(compact_at / 1000),
  token_limit: token_limit === undefined ? NO_LIMIT : { on: true, millions: String(token_limit / 1_000_000) },
  open_tasks_per_project: String(open_tasks_per_project),
  silent_minutes: String(silent_minutes),
  wiki: wiki ?? '',
  lessons_after: lessons_after === undefined ? '' : String(lessons_after),
  tailscale,
});

const numberText = (value: number | undefined) => (value === undefined ? '' : String(value));
export const projectText = (project: ProjectFile): ProjectText => ({
  name: project.name,
  folder: project.folder,
  team: project.team ?? '',
  merge: project.merge ?? '',
  pull_request: { then: project.pull_request?.then ?? '', how: project.pull_request?.how ?? '' },
  env_files: project.env_files ?? '',
  open_tasks_per_project: numberText(project.open_tasks_per_project),
  silent_minutes: numberText(project.silent_minutes),
  checks: project.checks.map(({ name, run, minutes, once }) => ({ name, run, minutes: String(minutes), once: once ?? false })),
  site: { on: !!project.site, run: project.site?.run ?? '', address: project.site?.address ?? '' },
  scripts: project.scripts ?? [],
  risky: (project.risky ?? []).map(({ name, files, lines, database }) => ({ name, files: files.join('\n'), lines: lines ?? '', database })),
});

/** The values to send, and the numbers that can't be read. The server knows all other rules. */
export type Read<V> = { value: V; problems: Problem[] };

function numbers() {
  const problems: Problem[] = [];
  const read = (path: Problem['path'], text: string, whole: boolean): number => {
    const value = Number(text);
    const fits = whole ? Number.isInteger(value) && value >= 1 : Number.isFinite(value) && value > 0;
    if (!fits) problems.push({ path, message: whole ? 'use a whole number, 1 or more' : 'use a number above 0' });
    return value;
  };
  return { problems, read };
}

/** The server speaks of tokens, and the field of thousands, so its rule is told here in its own words. */
const FEWEST = 100;
export const MOST_THOUSANDS = 1000;

/** The same for the limit of tokens, here and on the page of a task. */
export const MOST_MILLIONS = 1000;
export const LIMIT_RULE = `use a number from 0.1 to ${MOST_MILLIONS}. It counts in million tokens`;
/** Null when it is no number that lgtm takes. */
export function tokensIn(millions: string): number | null {
  const value = Number(millions);
  return value >= 0.1 && value <= MOST_MILLIONS ? Math.round(value * 1_000_000) : null;
}

export function readSettingsText({ models, compact_at, token_limit, wiki, lessons_after, tailscale, team, merge, pull_request, env_files, ...text }: SettingsText): Read<Settings> {
  const { problems, read } = numbers();
  const thousands = (path: Problem['path'], text: string): number => {
    const value = Number(text);
    if (!(value >= FEWEST && value <= MOST_THOUSANDS)) problems.push({ path, message: `use a number from ${FEWEST} to ${MOST_THOUSANDS}. It counts in thousands of tokens` });
    return Math.round(value * 1000);
  };
  const limit = token_limit.on ? tokensIn(token_limit.millions) : undefined;
  if (limit === null) problems.push({ path: ['token_limit'], message: LIMIT_RULE });
  // Windows copies a path with quotes around it.
  const folder = wiki.trim().replace(/^"(.*)"$/, '$1').trim();
  const value: Settings = {
    team, merge, pull_request, env_files,
    agents_at_once: read(['agents_at_once'], text.agents_at_once, true),
    models: linesOf(models),
    ...(compact_at.trim() && { compact_at: thousands(['compact_at'], compact_at) }),
    ...(limit && { token_limit: limit }),
    open_tasks_per_project: read(['open_tasks_per_project'], text.open_tasks_per_project, true),
    silent_minutes: read(['silent_minutes'], text.silent_minutes, false),
    ...(folder && { wiki: folder }),
    ...(lessons_after.trim() && { lessons_after: read(['lessons_after'], lessons_after, true) }),
    tailscale,
  };
  return { value, problems };
}

export const linesOf = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean);

export function readProjectText({ name, folder, team, merge, pull_request: { then, how }, env_files, open_tasks_per_project, silent_minutes, checks, site, scripts, risky }: ProjectText): Read<ProjectFile> {
  const { problems, read } = numbers();
  const value: ProjectFile = {
    name, folder,
    ...(team && { team }),
    ...(merge && { merge }),
    ...((then || how) && { pull_request: { ...(then && { then }), ...(how && { how }) } }),
    ...(env_files && { env_files }),
    ...(open_tasks_per_project.trim() && { open_tasks_per_project: read(['open_tasks_per_project'], open_tasks_per_project, true) }),
    ...(silent_minutes.trim() && { silent_minutes: read(['silent_minutes'], silent_minutes, false) }),
    checks: checks.map(({ name, run, minutes, once }, i) => ({ name, run, minutes: read(['checks', i, 'minutes'], minutes, false), ...(once && { once }) })),
    ...(site.on && { site: { run: site.run, address: site.address } }),
    ...(scripts.length && { scripts }),
    ...(risky.length && { risky: risky.map(({ name, files, lines, database }) => ({ name, files: linesOf(files), ...(lines.trim() && { lines }), database })) }),
  };
  return { value, problems };
}

const meant = (text: object) => JSON.stringify('site' in text && !(text.site as SiteText).on ? { ...text, site: null } : text);
export const sameText = (a: object, b: object) => meant(a) === meant(b);

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields => typeof value === 'object' && value !== null && !Array.isArray(value);

/** A row is the same one while it has its name. What you or they added stays, and what one of you removed is gone unless the other changed it. */
function rowsOnTop(newest: Fields[], yours: Fields[], from: Fields[]): unknown[] {
  const [news, olds] = [[...newest], [...from]];
  const take = (rows: Fields[], { name }: Fields) => {
    const at = rows.findIndex((row) => row.name === name);
    return at < 0 ? undefined : rows.splice(at, 1)[0];
  };
  const kept = yours.flatMap((row) => {
    const [now, old] = [take(news, row), take(olds, row)];
    if (!old) return [row];
    if (!now) return same(row, old) ? [] : [row];
    return [combine(now, row, old)];
  });
  return [...kept, ...news.filter((row) => {
    const old = take(olds, row);
    return !old || !same(row, old);
  })];
}

function combine(newest: unknown, yours: unknown, from: unknown): unknown {
  if (same(yours, from)) return newest;
  if (same(newest, from)) return yours;
  if (Array.isArray(newest) && Array.isArray(yours) && Array.isArray(from)) return rowsOnTop(newest, yours, from);
  if (isFields(newest) && isFields(yours) && isFields(from)) return Object.fromEntries(Object.entries(newest).map(([key, value]) => [key, combine(value, yours[key], from[key])]));
  return yours;
}
/** Your changes on top of a file that somebody else changed after you started. A field that both changed is as you left it. */
export const onTopOf = <T extends object>(newest: T, yours: T, from: T): T => combine(newest, yours, from) as T;

export function sentence(text: string): string {
  const said = text.charAt(0).toUpperCase() + text.slice(1);
  return /[.!?]$/.test(said) ? said : `${said}.`;
}

/** What is wrong, by the name of its field, such as `checks.0.run`. The empty name has what belongs to no field. */
export type Wrong = Record<string, string>;

/** Every field, and each list as a whole. */
function placesIn(text: object): Set<string> {
  const places = new Set(Object.keys(text));
  const add = (value: unknown, path: string) => {
    if (typeof value !== 'object' || value === null) return void places.add(path);
    for (const [key, inner] of Object.entries(value)) add(inner, `${path}.${key}`);
  };
  for (const [key, value] of Object.entries(text)) add(value, key);
  return places;
}

/** `sent` is the value that the problems are about. */
export function wrongIn(problems: Problem[], text: object, sent: unknown): Wrong {
  const places = placesIn(text);
  const wrong: Wrong = {};
  for (const { path, message } of problems) {
    let end = path.length;
    while (end && !places.has(path.slice(0, end).join('.'))) end--;
    const place = path.slice(0, end).join('.');
    // One line of a field with many has no place of its own, so the words name it.
    const line = end < path.length ? path.reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], sent) : undefined;
    const said = sentence(typeof line === 'string' ? `"${line}": ${message}` : message);
    wrong[place] = wrong[place] ? `${wrong[place]} ${said}` : said;
  }
  return wrong;
}

/** After a change of `place`, what was said about it, about its list and about what it holds is old. */
export const without = (wrong: Wrong, place: string): Wrong =>
  Object.fromEntries(Object.entries(wrong).filter(([one]) => one !== '' && one !== place && !one.startsWith(`${place}.`) && !place.startsWith(`${one}.`)));

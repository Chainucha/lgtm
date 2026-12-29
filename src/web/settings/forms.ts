import type { Problem, Project, Settings } from '../../server/settings.ts';

/** What stands in the fields. A number is text while you type it. */
export type SettingsText = { agents_at_once: string; open_tasks_per_project: string; silent_minutes: string; wiki: string; lessons_after: string; tailscale: boolean };
export type CheckText = { name: string; run: string; minutes: string; once: boolean };
export type ScriptText = NonNullable<Project['scripts']>[number];
/** `files` has one on each line. */
export type RiskyText = { name: string; files: string; lines: string; database: boolean };
/** A site that is off keeps its text until you save. */
export type SiteText = { on: boolean; run: string; address: string };
export type ProjectText = Omit<Project, 'checks' | 'site' | 'scripts' | 'risky'> & { checks: CheckText[]; site: SiteText; scripts: ScriptText[]; risky: RiskyText[] };

export type Option = { name: string; text: string; danger?: true };
/** What happens after your yes. A new way needs only its line here. */
export const MERGE: Record<Project['merge'], Option> = {
  lgtm: { name: 'Merge on this computer', text: "After your yes, lgtm tests the work with main and merges it here. It doesn't push." },
  hand: { name: 'By hand', text: 'After your yes, lgtm does nothing more. You merge the branch.' },
};
export const ENV_FILES: Record<Project['env_files'], Option> = {
  leave: { name: 'Leave them out', text: 'A copy of the project gets no .env files. This is the safe choice.' },
  copy: { name: 'Copy them', text: 'The copy may then use the real database.', danger: true },
};

export const NEW_CHECK: CheckText = { name: '', run: '', minutes: '10', once: false };
export const NEW_SCRIPT: ScriptText = { name: '', run: '', for: '' };
export const NEW_RISKY: RiskyText = { name: '', files: '', lines: '', database: false };

export const settingsText = ({ agents_at_once, open_tasks_per_project, silent_minutes, wiki, lessons_after, tailscale }: Settings): SettingsText => ({
  agents_at_once: String(agents_at_once),
  open_tasks_per_project: String(open_tasks_per_project),
  silent_minutes: String(silent_minutes),
  wiki: wiki ?? '',
  lessons_after: lessons_after === undefined ? '' : String(lessons_after),
  tailscale,
});

export const projectText = (project: Project): ProjectText => ({
  ...project,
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

export function readSettingsText({ wiki, lessons_after, tailscale, ...text }: SettingsText): Read<Settings> {
  const { problems, read } = numbers();
  const value: Settings = {
    agents_at_once: read(['agents_at_once'], text.agents_at_once, true),
    open_tasks_per_project: read(['open_tasks_per_project'], text.open_tasks_per_project, true),
    silent_minutes: read(['silent_minutes'], text.silent_minutes, false),
    ...(wiki.trim() && { wiki }),
    ...(lessons_after.trim() && { lessons_after: read(['lessons_after'], lessons_after, true) }),
    tailscale,
  };
  return { value, problems };
}

export const linesOf = (text: string) => text.split('\n').map((line) => line.trim()).filter(Boolean);

export function readProjectText({ checks, site, scripts, risky, ...rest }: ProjectText): Read<Project> {
  const { problems, read } = numbers();
  const value: Project = {
    ...rest,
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

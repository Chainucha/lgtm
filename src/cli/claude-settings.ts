import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { LISTEN_SECONDS } from './listen.ts';

/** What Claude may run without asking, so a task does not stop at every wake-up. On Windows it can use either tool. */
const RULES = ['Bash(lgtm:*)', 'PowerShell(lgtm:*)'];
/** From when a message went through Orca. lgtm added this rule itself. */
const OLD_RULE = 'Bash(orca orchestration check:*)';

/** Node does nothing with it. It says whose hook this is, to you and to the next setup. */
const NAME = 'lgtm listen';
/**
 * With `args` Claude starts Node itself, so no shell can differ and none waits beside it. A hook that ends with anything but 0 or 2 counts as failed
 * in every new chat, so an lgtm that is gone, or too old to listen, ends well and says nothing.
 */
const LISTEN = {
  type: 'command',
  command: 'node',
  args: ['-e', 'import(process.argv[2]).then((lgtm) => lgtm.listen()).catch(() => {})', NAME, pathToFileURL(join(import.meta.dirname, 'listen.ts')).href],
  asyncRewake: true,
  timeout: LISTEN_SECONDS,
};
/**
 * When a chat begins to listen: when it opens, and after each turn. Claude runs no hook after a turn that you stop with Esc or that ends at the usage limit,
 * so it also listens from each command of lgtm on. The filter keeps that hook away from every other command, and one filter can name only one tool.
 */
const HOOKS = {
  SessionStart: { hooks: [LISTEN] },
  Stop: { hooks: [LISTEN] },
  PostToolUse: { matcher: 'Bash|PowerShell', hooks: [{ ...LISTEN, if: 'Bash(lgtm *)' }, { ...LISTEN, if: 'PowerShell(lgtm *)' }] },
};

const handler = z.looseObject({ args: z.array(z.string()).optional() });
const settingsShape = z.looseObject({
  permissions: z.looseObject({ allow: z.array(z.string()).optional() }).optional(),
  hooks: z.record(z.string(), z.array(z.looseObject({ hooks: z.array(handler).optional() }))).optional(),
});
type Settings = z.infer<typeof settingsShape>;
type Groups = NonNullable<Settings['hooks']>[string];

const isOurs = ({ args }: z.infer<typeof handler>) => args?.includes(NAME) ?? false;

function withHook(groups: Groups, wanted: { hooks: object[] }): Groups {
  if (!groups.some(({ hooks }) => hooks?.some(isOurs))) return [...groups, wanted as Groups[number]];
  return groups.map((group) => {
    if (!group.hooks?.some(isOurs)) return group;
    if (group.hooks.every(isOurs)) return wanted as Groups[number];
    const first = group.hooks.findIndex(isOurs);
    return { ...group, hooks: group.hooks.flatMap((one, i) => (i === first ? (wanted.hooks as (typeof one)[]) : isOurs(one) ? [] : [one])) };
  });
}

/** Returns the settings text with what lgtm needs, and what is different in it. Everything else keeps its value and its place. */
export function withLgtm(text: string): { text: string; changes: string[] } {
  const settings = JSON.parse(text) as Settings;
  settingsShape.parse(settings);
  const changes: string[] = [];

  const allow = settings.permissions?.allow ?? [];
  const missing = RULES.filter((rule) => !allow.includes(rule));
  const rules = [...allow.filter((rule) => rule !== OLD_RULE), ...missing];
  for (const rule of missing) changes.push(`added the rule ${rule}`);
  if (allow.includes(OLD_RULE)) changes.push(`removed the rule ${OLD_RULE}`);

  const hooks = { ...settings.hooks };
  const [added, changed]: string[][] = [[], []];
  for (const [event, wanted] of Object.entries(HOOKS)) {
    const before = hooks[event] ?? [];
    const after = withHook(before, wanted);
    if (isDeepStrictEqual(before, after)) continue;
    (after.length > before.length ? added : changed)!.push(event);
    hooks[event] = after;
  }
  if (added!.length) changes.push(`added the hooks ${added!.join(', ')}`);
  if (changed!.length) changes.push(`changed the hooks ${changed!.join(', ')}`);

  if (!changes.length) return { text, changes };
  return { text: `${JSON.stringify({ ...settings, permissions: { ...settings.permissions, allow: rules }, hooks }, null, 2)}\n`, changes };
}

import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { LISTEN_SECONDS } from './listen.ts';

/** What Claude may run without asking, so a task does not stop at every wake-up. */
export const RULE = 'Bash(lgtm:*)';
/** From when a message went through Orca. lgtm added this rule itself. */
const OLD_RULE = 'Bash(orca orchestration check:*)';

const LISTEN = { type: 'command', command: 'lgtm listen', asyncRewake: true, timeout: LISTEN_SECONDS };
/**
 * When a chat begins to listen: when it opens, and after each turn. Claude runs no hook after a turn that you stop with Esc or that ends at the usage limit,
 * so it also listens from each command of lgtm on. The filter keeps that hook away from every other command.
 */
const HOOKS = {
  SessionStart: { hooks: [LISTEN] },
  Stop: { hooks: [LISTEN] },
  PostToolUse: { matcher: 'Bash', hooks: [{ ...LISTEN, if: 'Bash(lgtm *)' }] },
};

const handler = z.looseObject({ command: z.string().optional() });
const settingsShape = z.looseObject({
  permissions: z.looseObject({ allow: z.array(z.string()).optional() }).optional(),
  hooks: z.record(z.string(), z.array(z.looseObject({ hooks: z.array(handler).optional() }))).optional(),
});
type Settings = z.infer<typeof settingsShape>;
type Groups = NonNullable<Settings['hooks']>[string];

const isOurs = ({ command }: z.infer<typeof handler>) => command === LISTEN.command;

function withHook(groups: Groups, wanted: { hooks: object[] }): Groups {
  if (!groups.some(({ hooks }) => hooks?.some(isOurs))) return [...groups, wanted as Groups[number]];
  return groups.map((group) => (group.hooks?.some(isOurs) ? { ...group, hooks: group.hooks.map((one) => (isOurs(one) ? (wanted.hooks[0] as typeof one) : one)) } : group));
}

/** Returns the settings text with what lgtm needs, and what is different in it. Everything else keeps its value and its place. */
export function withLgtm(text: string): { text: string; changes: string[] } {
  const settings = JSON.parse(text) as Settings;
  settingsShape.parse(settings);
  const changes: string[] = [];

  const allow = settings.permissions?.allow ?? [];
  const rules = [...allow.filter((rule) => rule !== OLD_RULE), ...(allow.includes(RULE) ? [] : [RULE])];
  if (!allow.includes(RULE)) changes.push(`added the rule ${RULE}`);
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

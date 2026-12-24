import { z } from 'zod';

/** What Claude may run without asking, so a task does not stop at every wake-up. */
export const RULES = ['Bash(lgtm:*)', 'Bash(orca orchestration check:*)'];

const settingsShape = z.looseObject({
  permissions: z.looseObject({ allow: z.array(z.string()).optional() }).optional(),
});

/** Returns the settings text with the rules added, or the same text when they are already there. */
export function withRules(text: string): string {
  const settings = JSON.parse(text) as z.infer<typeof settingsShape>;
  settingsShape.parse(settings);
  const allow = settings.permissions?.allow ?? [];
  const missing = RULES.filter((rule) => !allow.includes(rule));
  if (missing.length === 0) return text;
  const permissions = { ...settings.permissions, allow: [...allow, ...missing] };
  return `${JSON.stringify({ ...settings, permissions }, null, 2)}\n`;
}

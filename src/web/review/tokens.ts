import { addTokens, amount, NO_TOKENS } from '../../core/weigh.ts';
import { HELP_STEP } from '../../core/tokens.ts';
import type { Review } from '../api.ts';
import { MOST_MILLIONS } from '../settings/forms.ts';

type Tokens = NonNullable<Review['tokens']>;
type Used = { name: string; used: number };

/** The other agents that help a loop are counted with the adviser, each under a step of its own. */
const HELPERS: Record<string, string> = { [`${HELP_STEP}researcher`]: 'Researcher', [`${HELP_STEP}brainstorm`]: 'Brainstorm' };

/** The same rows, summed in three ways: by kind, by step and by model. */
export function readTokens({ rows }: Tokens, loop: Review['loop']) {
  const all = rows.reduce(addTokens, NO_TOKENS);
  const nameOf = ({ who, step }: Tokens['rows'][number]) => (who === 'adviser' ? (HELPERS[step] ?? 'Adviser') : (loop.find(({ id }) => id === step)?.name ?? step));
  const sum = (some: Tokens['rows']) => some.reduce((total, { used }) => total + used, 0);
  const steps = [...Map.groupBy(rows, nameOf)].map(([name, some]): Used & { models: string[] } => ({ name, used: sum(some), models: [...new Set(some.map(({ model }) => model))] }));
  const models = [...Map.groupBy(rows, ({ model }) => model)].map(([name, some]): Used => ({ name, used: sum(some) })).sort((a, b) => b.used - a.used);
  return { kinds: { input: all.input, written: all.write5m + all.write1h, read: all.read, output: all.output }, steps, models };
}

/** What was used, in weighted tokens. A count that misses something says so. */
export function usedLine({ used, limit, missing }: Tokens): string {
  if (!used) return 'Not known';
  return `${missing ? 'At least ' : ''}${amount(used)}${limit === null ? '' : ` of ${amount(limit)}`}`;
}

/** In millions. */
export const nextLimit = ({ used, limit }: NonNullable<Review['overLimit']>): number => Math.min(Math.ceil((used + limit) / 1_000_000), MOST_MILLIONS);

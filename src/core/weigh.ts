/** The tokens of one or more messages, as Claude counts them. `write5m` and `write1h` went into its cache, and `read` came out of it. */
export type Tokens = { input: number; write5m: number; write1h: number; read: number; output: number };

export const NO_TOKENS: Tokens = { input: 0, write5m: 0, write1h: 0, read: 0, output: 0 };

export const addTokens = (a: Tokens, b: Tokens): Tokens =>
  ({ input: a.input + b.input, write5m: a.write5m + b.write5m, write1h: a.write1h + b.write1h, read: a.read + b.read, output: a.output + b.output });

/** What reading from the cache costs beside an input token. From Anthropic's price list on 31 December 2026. */
const READS: [RegExp, number][] = [
  [/(fable|mythos)-5-[12](?!\d)/, 0.025],
  [/(opus|sonnet)-5-[56](?!\d)/, 0.05],
];
const READ = 0.1;

/**
 * Counts every kind of token as input tokens of the same model that cost as much. The other numbers are the same for every model.
 * It says nothing about the price of one model beside another, so it is no amount of money.
 */
export function weigh(model: string, { input, write5m, write1h, read, output }: Tokens): number {
  const reading = READS.find(([name]) => name.test(model))?.[1] ?? READ;
  return input + 1.25 * write5m + 2 * write1h + reading * read + 5 * output;
}

/** About how many, in words. Something is never shown as 0. */
export function amount(tokens: number): string {
  if (tokens >= 999_500) return `${(tokens / 1_000_000).toLocaleString('en-GB', { maximumFractionDigits: 2 })} million`;
  if (tokens >= 1_000) return (Math.round(tokens / 1_000) * 1_000).toLocaleString('en-GB');
  return String(tokens > 0 ? Math.max(1, Math.round(tokens)) : 0);
}

/** The limit that Settings suggests, and the one of a loop on auto when nobody set another. In weighted tokens. */
export const SUGGESTED_LIMIT = 15_000_000;

/** What a task used when its limit stopped it. `uncounted` means that lgtm found no tokens of its last agents, so it does not know how many there were. */
export type OverLimit = { used: number; limit: number; uncounted?: true };
export const overWords = ({ used, limit, uncounted }: OverLimit) =>
  uncounted ? `lgtm can't count the tokens of this task any more, so its limit of ${amount(limit)} can't stop it` : `The task used ${amount(used)} weighted tokens, and its limit is ${amount(limit)}`;

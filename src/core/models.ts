/** From the cheapest to the strongest, in the words that Claude takes for its models. The planner chooses from the list in Settings, which starts with these. */
export const FIRST_MODELS = ['haiku', 'sonnet', 'opus'];

/** One word that stays one word in the command that starts an agent, and never reads as an option. */
export const isModelName = (name: string) => /^[a-z0-9][\w.-]{0,99}$/i.test(name);
export const MODEL_RULE = 'write one word, like opus or claude-opus-5-6';

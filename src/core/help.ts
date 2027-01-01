/** What lgtm asks, in this order, when the rounds of a loop bring it no further. */
export const LADDER = ['adviser', 'researcher', 'brainstorm'] as const;
export type Rung = (typeof LADDER)[number];

/** Nobody waits longer than this for advice, from the moment that the adviser begins. A later answer to you still shows, marked as late. */
export const ADVICE_LATE_MS = 2 * 60_000;

/** How each of the agents of a brainstorm looks at the same failure. One that sees what the others say only repeats it. */
export const ANGLES = [
  { name: 'the smallest fix', task: 'Look for the smallest fix: the least that must change so that this works.' },
  { name: 'a different design', task: 'Take it that the way of the failed rounds can not work, and propose a different design.' },
  { name: 'a wrong assumption', task: 'Question an assumption that all the failed rounds shared, or the test, or the decision itself. Say which one is wrong, and what follows from that.' },
] as const;

/**
 * `agent` does it. `name` is who lgtm asks, inside a sentence, and `waits` is what the next round waits for. `does` is the name of the work on the pages.
 * `starts` is the first word of a whole answer. `lateMs` counts for each agent from its own start.
 */
type Way = { agent: string; name: string; waits: string; does: string; starts: string; lateMs: number };
export const HELP: Record<Rung, Way> = {
  adviser: { agent: 'adviser', name: 'the adviser', waits: 'the adviser', does: 'Advice', starts: 'Advice', lateMs: ADVICE_LATE_MS },
  researcher: { agent: 'researcher', name: 'the researcher', waits: 'the researcher', does: 'Facts', starts: 'Facts', lateMs: 10 * 60_000 },
  brainstorm: { agent: 'tech-lead', name: 'three agents for new ideas', waits: 'the ideas of three agents', does: 'Proposal', starts: 'Proposal', lateMs: 5 * 60_000 },
};
export const helpersOf = (rung: Rung): number => (rung === 'brainstorm' ? ANGLES.length : 1);

/** What became of one agent: what it said, or why nothing came. `unasked` means that it never began, so it can still be asked about the same failure. */
export type Answer = { text: string } | { none: string; unasked?: true };
/** What lgtm asked after a round that failed, with one answer for each agent. Null while it waits for that one. */
export type Help = { rung: Rung; answers: (Answer | null)[] };
/** The same for one agent, in words. */
export type Said = { who: string; text?: string; none?: string };

export const textOf = (answer: Answer | null): string | undefined => (answer && 'text' in answer ? answer.text : undefined);
export const hasCome = ({ answers }: Help): boolean => answers.some((answer) => textOf(answer) !== undefined);
export const wasAsked = ({ answers }: Help): boolean => answers.some((answer) => answer === null || 'text' in answer || !answer.unasked);

/** Who it is, inside a sentence. */
export const helperName = (rung: Rung, helper: number): string => (rung === 'brainstorm' ? `the ${HELP.brainstorm.agent} for ${ANGLES[helper]!.name}` : HELP[rung].name);
export const saidBy = ({ rung, answers }: Help): Said[] => answers.map((answer, i) => {
  const text = textOf(answer);
  return { who: helperName(rung, i), ...(text !== undefined ? { text } : answer && 'none' in answer && { none: answer.none }) };
});

/** Whether an agent gave what it was asked for, and not a note such as "I wait for a search". */
export const isHelp = (rung: Rung) => (text: string): boolean => new RegExp(String.raw`^[\s*_\`>#-]*${HELP[rung].starts}:`, 'i').test(text);

const LIST = new Intl.ListFormat('en-GB');
export const namesOfRungs = (rungs: Rung[]): string => LIST.format(rungs.map((rung) => HELP[rung].name));
/** Why lgtm skipped help. Empty when it skipped none. `noFacts` means that nothing in the failure can be looked up. */
export function leftOutWords(rungs: Rung[], noFacts = false): string {
  const agents = rungs.map((rung) => HELP[rung].agent);
  const missing = agents.length ? `lgtm did not ask ${LIST.format(agents)}, because ${agents.length === 1 ? 'this agent is' : 'these agents are'} not installed.` : '';
  return [missing, noFacts && `lgtm did not ask ${HELP.researcher.agent}, because there is nothing to look up in this failure.`].filter(Boolean).join(' ');
}

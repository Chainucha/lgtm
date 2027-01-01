import { ownWords } from './own-words.ts';
import type { Judgement, Ruling } from './proof.ts';
import type { Failure } from './rounds.ts';
import type { Decision } from './task.ts';

/** How the agent that judges says it, one line for each criterion. */
export const RULING_FORMS = [
  'MET: 2 | what shows it, with the file, test or page',
  'NOT MET: 2 | what is missing',
  'CANNOT TELL: 2 | why',
];

const LINE = /^[\s*_`>#-]*(NOT MET|CANNOT TELL|MET)[*_`]*:[*_` \t]*(\d+)[*_` \t]*(?:\|[ \t]*(.*?))?[\s*_`]*$/gim;
/** Words that stand in the place of a proof and are none. The form itself is one, when it comes back unchanged. */
const EMPTY = /^(nothing|none|n\/a|what shows it(, with the file, test or page)?)?\W*$/i;
/** Two lines about one criterion can't both be right, so the worse one counts. */
const WORST: Ruling['verdict'][] = ['not met', 'cannot tell', 'met'];

const NO_LINE = 'The agent wrote no line about it';
const NOTHING_SHOWN = 'The agent said that it is met, and not what shows it';

/** The criteria, each with its number among all decisions. */
export const criteriaIn = (decisions: Decision[]): { number: number; decision: Decision }[] => decisions.flatMap((decision, i) => (decision.judge ? [{ number: i + 1, decision }] : []));

/**
 * Reads what the agent found. Each criterion gets a ruling, and only a line that says what shows it can be "met".
 * `found` is how many criteria it wrote a line about. `problems` are to ask it once more, and a line with a wrong number is about nothing.
 */
export function readRulings(text: string, decisions: Decision[]): { rulings: Ruling[]; found: number; problems: string[] } {
  const lines = [...ownWords(text).matchAll(LINE)].map(([, verdict, number, says = '']) => ({ verdict: verdict!.toLowerCase() as Ruling['verdict'], number: Number(number), says: says.trim() }));
  const problems: string[] = [];
  let found = 0;
  const rulings = criteriaIn(decisions).map(({ number, decision }): Ruling => {
    const own = lines.filter((line) => line.number === number).sort((a, b) => WORST.indexOf(a.verdict) - WORST.indexOf(b.verdict))[0];
    if (own) found++;
    else problems.push(`There is no line about criterion ${number}: ${decision.text.split('\n')[0]}`);
    if (!own) return { decision: decision.id, verdict: 'cannot tell', says: NO_LINE };
    if (own.verdict !== 'met' || !EMPTY.test(own.says)) return { decision: decision.id, verdict: own.verdict, says: own.says || 'The agent gave no reason' };
    problems.push(`The line about criterion ${number} does not say what shows it`);
    return { decision: decision.id, verdict: 'cannot tell', says: NOTHING_SHOWN };
  });
  return { rulings, found, problems };
}

/**
 * The criteria that no agent found met, each by its number and name, so that two rounds can be compared.
 * A judgement holds only for the files it saw, and `version` names those that the goal is decided for.
 */
export function notMet(decisions: Decision[], judgement: Judgement | undefined, version: string): Failure[] {
  const criteria = criteriaIn(decisions);
  const isOld = criteria.length > 0 && judgement !== undefined && judgement.version !== version;
  const open = criteria.flatMap(({ number, decision }): Failure[] => {
    const ruling = judgement?.rulings.find((one) => one.decision === decision.id);
    if (ruling?.verdict === 'met') return [];
    const says = !ruling ? 'No agent judged it yet' : ruling.verdict === 'not met' ? `Not met. ${ruling.says}` : `The agent could not tell. ${ruling.says}`;
    return [{ kind: 'criterion', name: `${number}. ${decision.text.split('\n')[0]}`, says }];
  });
  return isOld ? [...open, { kind: 'folder', name: 'Files changed before or while the agent judged' }] : open;
}

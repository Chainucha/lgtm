import type { Says } from '../../core/proof.ts';
import type { Review, Shown } from '../api.ts';
import { count } from '../words.ts';
import type { Known } from './know.ts';
import { type Comparison, comparisons, type Look } from './look.ts';

/** One sentence of the worker on what is different. `key` says which picture it is about, and is empty when there is only one. */
export type Claim = { key: string; name: string; says: Says | null };

/** What stands in the four frames of a decision with pictures. The first one is what you asked. `none` fills a frame that has no proof. */
export type EvidenceBoard = {
  kind: 'ui change' | 'design comparison';
  /** Only what lgtm opened or ran itself, without any word that the worker chose. */
  saw: { comparisons: Comparison[]; tests: Shown[]; none: string | null };
  says: { claims: Claim[]; comparisons: Comparison[]; none: string | null };
  /** `said` are the worker's words, and `risks` is what lgtm knows. */
  left: { said: string[]; none: string | null; risks: string[] };
};

type Facts = Pick<Review, 'parts' | 'found'> & { inShort: Pick<Review['inShort'], 'notDone'> };
type Judged = Review['decisions'][number];

const NO_PROOF = 'No proof.';
const isTheirs = ({ looks }: Comparison) => looks.some(({ byWorker }) => byWorker);
/** You can delete a picture, and lgtm saw the page all the same. */
const hadPicture = ({ pictures, deletedAt }: Look) => pictures.length > 0 || deletedAt !== undefined;
/** An older look of a page is only there to compare with. */
export const looksOfNow = ({ kind, looks }: Comparison) => (kind === 'page' ? looks.slice(-1) : looks);

/** "Step 2" or "Version B". A page is called by its address. */
export const placeOf = ({ kind, title }: Pick<Comparison, 'kind' | 'title'>, { key }: Look) => ({ page: `Page ${title}`, steps: `Step ${key}`, versions: `Version ${key}` })[kind];

/** The worker chose the names, and one like "Proven by lgtm" would look like proof. */
function withoutNames(comparison: Comparison): Comparison {
  if (comparison.kind === 'page') return comparison;
  const looks = comparison.looks.map((look) => ({ ...look, name: '', says: null }));
  return { ...comparison, looks, title: looks.length > 1 ? comparison.title : placeOf(comparison, looks[0]!) };
}

/** Why nothing stands under "lgtm saw". */
function whyNone(theirs: Comparison[]): string {
  const [first] = theirs;
  if (!first) return `${NO_PROOF} lgtm has no picture of it.`;
  const looks = theirs.flatMap((one) => one.looks);
  const what = theirs.length > 1 ? 'picture' : first.kind === 'versions' ? 'version' : 'step';
  const onSite = looks.filter(({ byWorker }) => !byWorker);
  // The site can fail to start, and then lgtm has no picture of a page it should open.
  const opened = onSite.filter(hadPicture).length;
  if (opened) return `${NO_PROOF} lgtm opened only ${opened} of ${count(looks.length, what)} itself.`;
  if (onSite.length) return `${NO_PROOF} lgtm opened none of these ${count(looks.length, what)} itself.`;
  return `${NO_PROOF} ${looks.length > 1 ? `These ${what}s are files` : `This ${what} is a file`} the worker made.`;
}

function leftOf({ parts, found, inShort }: Facts, { decision, outOfDate }: Judged, known: Known[]): EvidenceBoard['left'] {
  const { said } = inShort.notDone;
  const partOf = (id: string | undefined) => parts.find((part) => part.id === id);
  // An older part does not say which decisions are its own, so it can be about this one.
  const isElsewhere = (id: string | undefined) => partOf(id)?.decisions?.includes(decision.id) === false;
  const own = (said ?? []).filter(({ part }) => !isElsewhere(part));
  const elsewhere = (said ?? []).length - own.length;
  const words = [
    ...own.flatMap(({ part, text }) => (part ? [`${partOf(part)?.name ?? 'A part'}: ${text}`] : [])),
    ...own.flatMap(({ part, text }) => (part ? [] : [text])),
  ];
  const nothing = elsewhere ? `Nothing for this decision, the worker says. ${count(elsewhere, 'thing')} ${elsewhere === 1 ? 'is' : 'are'} left out of others.` : 'Nothing, the worker says.';
  return {
    said: words.length || !said ? words : [nothing],
    none: said ? null : `${NO_PROOF} The worker did not say what is left out.`,
    risks: [
      ...(outOfDate ? ['The code changed after lgtm looked at this.'] : []),
      ...known.map(({ short }) => `${short}.`),
      ...found.map(({ name }) => `High risk, found in the code: ${name}.`),
      ...parts.filter(({ risk, decisions }) => risk === 'high' && decisions?.includes(decision.id)).map(({ name, changesDatabase }) => `High risk${changesDatabase ? ', changes the database' : ''}: ${name}.`),
    ],
  };
}

/**
 * Sorts the evidence for one decision by who made it. Null when there is no picture to sort, because a list of tests says enough by itself.
 * A flow or a choice with one file of the worker in it counts as the worker's as a whole.
 */
export function boardOf(review: Facts, judged: Judged, known: Known[]): EvidenceBoard | null {
  const all = comparisons(judged.shows);
  if (!all.length) return null;
  const tests = judged.shows.filter(({ kind }) => kind === 'test');
  const [own, theirs] = [all.filter((one) => !isTheirs(one)), all.filter(isTheirs)];
  const hasProof = tests.some(({ result }) => result !== 'missing') || own.some((one) => looksOfNow(one).some(hadPicture));
  const claims = all.flatMap((one) => looksOfNow(one).map((look): Claim => ({ key: all.length === 1 && one.kind === 'page' ? '' : placeOf(one, look), name: look.name, says: look.says })));
  return {
    kind: all.some(({ kind }) => kind === 'versions') ? 'design comparison' : 'ui change',
    saw: { comparisons: own.map(withoutNames), tests, none: hasProof ? null : whyNone(theirs) },
    says: { claims, comparisons: theirs, none: claims.some(({ says }) => says) ? null : `${NO_PROOF} The worker did not say what changed.` },
    left: leftOf(review, judged, known),
  };
}

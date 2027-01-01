import type { Review } from '../api.ts';
import { count } from '../words.ts';

/** What you can ask of the worker about it. With `edit` you write the rest yourself. */
export type Ask = { button: string; comment: string; edit?: true };
export type Known = {
  key: 'clash' | 'unsaved' | 'along' | 'left out' | 'outside' | 'gone' | 'skipped';
  /** Fits in one line on a phone. */
  short: string;
  text: string;
  /** Empty where the text names the only one. */
  names: string[];
  ask: Ask | null;
};

/** "1 test is gone: this one" or "2 tests are gone:" with the names below. */
const listed = (names: string[], say: (many: boolean) => string) => ({
  text: names.length === 1 ? `${say(false)}: ${names[0]}.` : `${say(true)}:`,
  names: names.length === 1 ? [] : names,
});
const why = (names: string[], what: string): Ask => ({ button: 'Ask why', comment: names.length === 1 ? `Why is this test ${what}? ${names[0]}` : `Why are these tests ${what}? ${names.join(', ')}`, edit: true });

/** What you should know before your yes, the worst first. It never blocks, because it was true at one moment and the merge looks again. */
export function thingsToKnow({ mergeTrouble, goesAlong, leftOut, swarm, tests }: Pick<Review, 'mergeTrouble' | 'goesAlong' | 'leftOut' | 'tests'> & Partial<Pick<Review, 'swarm'>>): Known[] {
  const { into = '', clash = [], unsaved = [] } = mergeTrouble ?? {};
  const { gone = [], skipped = [] } = tests ?? {};
  const [one] = clash;
  const all: Known[] = [];
  if (one !== undefined) {
    all.push({
      key: 'clash', short: 'This would not merge',
      text: `This would not merge. ${into} changed the same lines in ${clash.length === 1 ? `${one}.` : 'these files:'}`, names: clash.length === 1 ? [] : clash,
      ask: { button: 'Ask to solve it', comment: `Bring this up to date with ${into}. These files clash: ${clash.join(', ')}.` },
    });
  }
  if (unsaved.length) {
    all.push({ key: 'unsaved', short: 'Unsaved work is in the way', text: `Unsaved work on your computer is in the way of the merge. Save it or undo it there first: ${unsaved.length === 1 ? `${unsaved[0]}.` : ''}`.trim(), names: unsaved.length === 1 ? [] : unsaved, ask: null });
  }
  if (goesAlong.length) {
    all.push({
      key: 'along', short: `${count(goesAlong.length, 'other commit')} ${goesAlong.length === 1 ? 'goes' : 'go'} to origin too`,
      ...listed(goesAlong, (many) => (many ? `${goesAlong.length} commits of your main branch are not at origin yet, and they go there with this work` : '1 commit of your main branch is not at origin yet, and it goes there with this work')), ask: null,
    });
  }
  if (leftOut.length) {
    all.push({
      key: 'left out', short: `${count(leftOut.length, 'file')} ${leftOut.length === 1 ? 'is' : 'are'} not in a commit`,
      ...listed(leftOut, (many) => (many ? `${leftOut.length} files are not in a commit, so they would not be merged` : '1 file is not in a commit, so it would not be merged')),
      ask: { button: 'Ask for a commit', comment: `Commit what belongs to this task. These files are in no commit: ${leftOut.join(', ')}.` },
    });
  }
  if (swarm?.outside.length) {
    const files = swarm.outside.map(({ file, agent }) => `${file}, by agent ${agent}`);
    all.push({
      key: 'outside', short: `${count(files.length, 'file')} ${files.length === 1 ? 'was' : 'were'} not in the plan of an agent`,
      ...listed(files, (many) => (many ? `The agents changed ${files.length} files that the plan did not name for them` : 'An agent changed a file that the plan did not name for it')), ask: null,
    });
  }
  if (gone.length) all.push({ key: 'gone', short: `${count(gone.length, 'test')} ${gone.length === 1 ? 'is' : 'are'} gone or renamed`, ...listed(gone, (many) => (many ? `${gone.length} tests are gone or renamed` : '1 test is gone or renamed')), ask: why(gone, 'gone') });
  if (skipped.length) all.push({ key: 'skipped', short: `${count(skipped.length, 'test')} ${skipped.length === 1 ? 'is' : 'are'} skipped now`, ...listed(skipped, (many) => (many ? `${skipped.length} tests are skipped now` : '1 test is skipped now')), ask: why(skipped, 'skipped') });
  return all;
}

/** The merge would stop on this, so it takes the green button from your yes. */
export const troubleIn = (known: Known[]) => known.find(({ key }) => key === 'clash' || key === 'unsaved');

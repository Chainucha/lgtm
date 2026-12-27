import type { Review } from '../api.ts';

type Short = Review['inShort'];
/** `from` says whose words they are. `waits`: it needs you. */
export type ShortLine = { label: string; from: string; text: string; waits: boolean };

const AND = new Intl.ListFormat('en-GB');
const ended = (text: string) => (/[.?!…]["”)]?$/.test(text) ? text : `${text}.`);

/** A task in four lines, always the same ones in the same order. */
export function shortLines({ done, checked, notDone, needed }: Short): ShortLine[] {
  const line = (label: string, text: string, from = '', waits = false): ShortLine => ({ label, from, text, waits });
  return [
    done.by === null ? line('Done', ended(done.text)) : line('Done', `"${ended(done.text)}"`, done.by === 'Your terminal' ? 'Your terminal says:' : `${done.by} says:`),
    line('Checked', ended(checked.text), checked.went === null ? '' : 'Checked by lgtm:'),
    line('Not done', ended(notDone.text)),
    line('Decision needed', ended(needed.text), '', needed.kind !== null),
  ];
}

/** Beside the decisions only what lgtm checked and what is left out, because the rest stands there already. Before any work there is nothing to say. */
export function briefLines(short: Short): ShortLine[] {
  const says = { Checked: short.checked.went !== null, 'Not done': short.done.by !== null };
  return shortLines(short).filter(({ label }) => says[label as keyof typeof says]);
}

/** Without this you would take the lines for the work of now. */
export const againWords = ({ again }: Short, lines: ShortLine[]) => {
  const before = lines.map(({ label }) => label).filter((label) => label !== 'Decision needed');
  return again && before.length ? `The task went back to the worker. ${AND.format(before)} ${before.length === 1 ? 'is' : 'are'} about the try before this one.` : '';
};

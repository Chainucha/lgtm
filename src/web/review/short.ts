import type { Review } from '../api.ts';

type Short = Review['inShort'];
/** `from` says whose words they are. `waits`: it needs you. */
export type ShortLine = { label: string; from: string; text: string; waits: boolean };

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

/** Without this you would take the lines for the work of now. */
export const againWords = ({ again }: Short) => (again ? 'The task went back to the worker. Done, Checked and Not done are about the try before this one.' : '');

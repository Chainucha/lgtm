import { useEffect, useReducer, useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { keep, readKept, type Review, send, useKept } from '../api.ts';
import { Sheet } from '../shell/Sheet.tsx';
import { splitDecision } from '../words.ts';
import { type Sending, useSending } from './useSending.ts';

/** Null is the whole task. */
export type About = string | null;

const draftKey = (review: Review, about: About) => `draft.${review.id}.${about ?? 'task'}`;
const dropDraft = (review: Review, about: About) => keep(draftKey(review, about), '');
const draftsOf = (review: Review) =>
  [null, ...review.decisions.map(({ decision }) => decision.id)].flatMap((decision) => {
    const text = readKept(draftKey(review, decision), '').trim();
    return text ? [{ decision, text }] : [];
  });

export type Change = { key: string; decision: About; text: string; saved: boolean; remove: () => Promise<unknown> | void };

/** Everything that would go to the worker: what you saved, and what you typed but did not save. */
export function useChanges(review: Review): Change[] {
  const [, look] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    window.addEventListener('lgtm-kept', look);
    return () => window.removeEventListener('lgtm-kept', look);
  }, []);
  if (!review.yourTurn) return [];
  return [
    ...review.comments.filter(({ sent }) => !sent).map(({ id, decision, text }) => ({ key: String(id), decision, text, saved: true, remove: () => send('DELETE', `/api/tasks/${review.id}/comments/${id}`) })),
    ...draftsOf(review).map((draft) => ({ ...draft, key: `draft ${draft.decision}`, saved: false, remove: () => dropDraft(review, draft.decision) })),
  ];
}

export async function sendChanges(review: Review, changes: Change[]): Promise<void> {
  for (const { decision, text } of changes.filter(({ saved }) => !saved)) {
    await send('POST', `/api/tasks/${review.id}/comments`, { decision, text });
    dropDraft(review, decision);
  }
  await send('POST', `/api/tasks/${review.id}/changes`);
}

const nameOf = (review: Review, about: About) => splitDecision(review.decisions.find(({ decision }) => decision.id === about)?.decision.text ?? 'The whole task').title;

const SHOWN = 'rounded-lg bg-raised px-4 py-3';

/** What goes out when you send your changes, with a way to take each back. */
export const ChangeList = ({ review, changes, sending }: { review: Review; changes: Change[]; sending: Sending }) => (
  <ul className="space-y-3">
    {changes.map(({ key, decision, text, saved, remove }) => (
      <li key={key} className={SHOWN}>
        <p className="line-clamp-1 text-small text-soft">{nameOf(review, decision)}{!saved && ', not saved yet'}</p>
        <div className="flex items-start gap-2">
          <p className="min-w-0 flex-1 break-words whitespace-pre-wrap">{text}</p>
          <ActButton variant="ghost" size="sm" className="-mr-2" busy={sending.busy} onClick={() => void sending.run(async () => remove())}>Remove</ActButton>
        </div>
      </li>
    ))}
  </ul>
);

/** What you said about one decision or about the whole task. `without` stands somewhere else already. */
export function Comments({ review, about, sending, without }: { review: Review; about: About; sending: Sending; without?: number | undefined }) {
  const own = review.comments.filter(({ id, decision }) => decision === about && id !== without);
  if (!own.length) return null;
  return (
    <ul className="space-y-2">
      {own.map(({ id, text, sent }) => (
        <li key={id} className={`${SHOWN} flex items-start gap-2`}>
          <div className="min-w-0 flex-1">
            <p className="text-small text-soft">{sent ? 'You asked, and it was sent' : 'You ask. It goes out at the end'}</p>
            <p className="break-words whitespace-pre-wrap">{text}</p>
          </div>
          {!sent && <ActButton variant="ghost" size="sm" className="-mr-2" busy={sending.busy} onClick={() => void sending.run(() => send('DELETE', `/api/tasks/${review.id}/comments/${id}`))}>Remove</ActButton>}
        </li>
      ))}
    </ul>
  );
}

export type Asking = {
  /** What the comment can be about. With more than one, you choose first. */
  about: About[];
  label?: string;
  /** What the field starts with. It counts only once you save it. */
  text?: string;
};

type SheetProps = { review: Review; asking: Asking; reload: () => Promise<void>; onClose: () => void };

/** What you type is kept until you save or cancel it, also when you close this. */
export function ChangeSheet({ review, asking: { about, label = 'What should change?', text }, reload, onClose }: SheetProps) {
  const [chosen, setChosen] = useState(about.length === 1 ? about[0] : undefined);
  return (
    <Sheet title={chosen === undefined ? 'What is it about?' : label} onClose={onClose}>
      {chosen !== undefined ? <Form review={review} about={chosen} label={label} start={text} reload={reload} onClose={onClose} /> : (
        <ul className="space-y-2">
          {about.map((one) => (
            <li key={one}><Button variant="outline" className="h-auto min-h-12 w-full justify-start py-2 text-left whitespace-normal" onClick={() => setChosen(one)}><span className="line-clamp-2 break-words">{nameOf(review, one)}</span></Button></li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

type FormProps = Omit<SheetProps, 'asking'> & { about: About; label: string; start: string | undefined };
function Form({ review, about, label, start = '', reload, onClose }: FormProps) {
  const [typed, setTyped] = useKept(draftKey(review, about), '');
  const [suggested, setSuggested] = useState(typed ? '' : start);
  const text = typed || suggested;
  const setText = (to: string) => {
    setSuggested('');
    setTyped(to);
  };
  const { busy, problem, run } = useSending(reload);
  const save = async () => {
    if (!text.trim()) return;
    if (!(await run(() => send('POST', `/api/tasks/${review.id}/comments`, { decision: about, text })))) return;
    setText('');
    onClose();
  };
  return (
    <div className="space-y-3">
      <p className="line-clamp-2 break-words text-soft">{nameOf(review, about)}</p>
      <Textarea data-first autoFocus aria-label={label} rows={3} value={text} onChange={(event) => setText(event.target.value)} className="min-h-24" />
      <div className="flex gap-3">
        <ActButton size="lg" className="max-sm:flex-1" busy={busy || !text.trim()} onClick={() => void save()}>Save comment</ActButton>
        <Button size="lg" variant="ghost" onClick={() => (setText(''), onClose())}>Cancel</Button>
      </div>
      {problem && <p role="alert" className="text-red">{problem}</p>}
    </div>
  );
}

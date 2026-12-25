import { useEffect, useId, useRef, useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { messageOf, type Review, send, keep, readKept, useKept } from '../api.ts';

type Props = { review: Review; decision: string | null; label?: string; reload: () => Promise<void> };

export const draftKey = (review: Review, decision: string | null) => `draft.${review.id}.${decision ?? 'task'}`;

/** What you typed on this page but did not save. */
export const draftsOf = (review: Review) =>
  [null, ...review.decisions.map(({ decision }) => decision.id)].flatMap((decision) => {
    const text = readKept(draftKey(review, decision), '').trim();
    return text ? [{ decision, text }] : [];
  });

export const dropDraft = (review: Review, decision: string | null) => keep(draftKey(review, decision), '');

/** Comments are saved at once and go out together when you ask for the changes. Text you did not save yet is kept too. */
export function Comments({ review, decision, label, reload }: Props) {
  const [text, setText] = useKept(draftKey(review, decision), '');
  const [open, setOpen] = useState(text !== '');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useId();
  const field = useRef<HTMLTextAreaElement>(null);
  const wantsFocus = useRef(false);
  const own = review.comments.filter((comment) => comment.decision === decision);

  // The text can also go out with the change request. Then this box is done.
  const had = useRef(text);
  useEffect(() => {
    if (had.current && !text && document.activeElement !== field.current) setOpen(false);
    had.current = text;
  }, [text]);

  // A label from outside means you just did something that this comment goes on with.
  useEffect(() => {
    if (!label) return;
    wantsFocus.current = true;
    setOpen(true);
  }, [label]);
  useEffect(() => {
    if (!open || !wantsFocus.current) return;
    field.current?.focus();
    wantsFocus.current = false;
  }, [open, label]);

  const act = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
      setProblem('');
      await reload();
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    setText('');
    setOpen(false);
  };
  const save = () =>
    act(async () => {
      if (!text.trim()) return;
      await send('POST', `/api/tasks/${review.id}/comments`, { decision, text });
      close();
    });

  return (
    <div className="space-y-3 empty:hidden">
      {own.length > 0 && (
        <ul className="space-y-2">
          {own.map((comment) => (
            <li key={comment.id} className="flex items-start gap-3 rounded-md bg-panel px-3 py-2">
              <p className="min-w-0 flex-1 break-words whitespace-pre-wrap">{comment.text}</p>
              {comment.sent
                ? <span className="text-soft">Sent</span>
                : <ActButton variant="ghost" size="sm" busy={busy} onClick={() => act(() => send('DELETE', `/api/tasks/${review.id}/comments/${comment.id}`))}>Remove</ActButton>}
            </li>
          ))}
        </ul>
      )}
      {review.yourTurn && !open && (
        <Button
          variant="ghost"
          size="sm"
          className="max-sm:h-10"
          onClick={() => {
            wantsFocus.current = true;
            setOpen(true);
          }}
        >
          Ask for a change
        </Button>
      )}
      {review.yourTurn && open && (
        <div className="space-y-2">
          <label htmlFor={box} className="block text-soft">{label || 'What should change?'}</label>
          <Textarea ref={field} id={box} value={text} onChange={(event) => setText(event.target.value)} className="text-[15px]" />
          <div className="flex gap-2">
            <ActButton variant="secondary" size="sm" busy={busy || !text.trim()} onClick={save}>Save comment</ActButton>
            <Button variant="ghost" size="sm" onClick={close}>Cancel</Button>
          </div>
        </div>
      )}
      {problem && <p role="alert" className="text-red">{problem}</p>}
    </div>
  );
}

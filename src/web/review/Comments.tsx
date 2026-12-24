import { useId, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { messageOf, type Review, send } from '../api.ts';

type Props = { review: Review; decision: string | null; label: string; reload: () => Promise<void> };

/** Comments are saved at once and go out together when you ask for the changes. */
export function Comments({ review, decision, label, reload }: Props) {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const box = useId();
  const own = review.comments.filter((comment) => comment.decision === decision);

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
  const save = () =>
    act(async () => {
      await send('POST', `/api/tasks/${review.id}/comments`, { decision, text });
      setText('');
    });

  return (
    <div className="space-y-3">
      {own.length > 0 && (
        <ul className="space-y-2">
          {own.map((comment) => (
            <li key={comment.id} className="flex items-start gap-3 rounded-md bg-panel px-3 py-2">
              <p className="flex-1 break-words whitespace-pre-wrap">{comment.text}</p>
              {comment.sent
                ? <span className="text-soft">Sent</span>
                : <Button variant="ghost" size="sm" disabled={busy} onClick={() => act(() => send('DELETE', `/api/tasks/${review.id}/comments/${comment.id}`))}>Remove</Button>}
            </li>
          ))}
        </ul>
      )}
      {review.yourTurn && (
        <div className="space-y-2">
          <label htmlFor={box} className="block text-soft">{label}</label>
          <Textarea id={box} value={text} onChange={(event) => setText(event.target.value)} placeholder="What should change?" className="text-[15px]" />
          <Button variant="secondary" size="sm" disabled={busy || !text.trim()} onClick={save}>Save comment</Button>
        </div>
      )}
      {problem && <p role="alert" className="text-red">{problem}</p>}
    </div>
  );
}

import { useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Button } from '@/components/ui/button.tsx';
import type { Removed, RemovalAnswer } from '../../server/removal.ts';
import { ask, messageOf, OutOfDate, post } from '../api.ts';
import { Sheet } from '../shell/Sheet.tsx';
import { useToast } from '../shell/Toasts.tsx';
import { bytesText } from '../words.ts';
import { afterWords, goesOf, ownOf, staysOf } from './removal.ts';

/** Only on the page of a task that ended. */
export function RemoveTask({ id }: { id: number }) {
  const [answer, setAnswer] = useState<{ removal: RemovalAnswer } | { why: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const look = async () => {
    setBusy(true);
    try {
      setAnswer({ removal: (await (await ask(`/api/database/tasks/${id}`)).json()) as RemovalAnswer });
    } catch (error) {
      setAnswer({ why: messageOf(error) });
    }
    setBusy(false);
  };
  const close = () => setAnswer(null);
  return (
    <>
      <Button variant="ghost" disabled={busy} className="-ml-3 h-11 px-3 text-label text-soft hover:text-text" onClick={() => void look()}>Remove this task</Button>
      {answer && ('why' in answer
        ? <Sheet title="This task can’t be removed now" onClose={close}><p className="break-words">{answer.why}.</p><div className="mt-6 flex justify-end"><Button data-first variant="outline" onClick={close}>Close</Button></div></Sheet>
        : <Question id={id} removal={answer.removal} again={look} onClose={close} />)}
    </>
  );
}

/** `isWarning` is for what you could miss. That list can be long, so it scrolls in its own box. */
const Lines = ({ title, lines, isWarning = false }: { title: string; lines: string[]; isWarning?: boolean }) => (
  <section aria-label={title}>
    <h3 className={`text-label font-bold ${isWarning ? 'text-amber' : ''}`}>{title}</h3>
    <ul {...(isWarning && { tabIndex: 0 })} className={`${isWarning ? 'max-h-48 overflow-y-auto' : ''} mt-1 list-disc space-y-1 pl-5`}>{lines.map((line) => <li key={line} className="break-words">{line}</li>)}</ul>
  </section>
);

function Question({ id, removal, again, onClose }: { id: number; removal: RemovalAnswer; again: () => Promise<void>; onClose: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [wrong, setWrong] = useState('');
  const own = ownOf(removal);
  const { lines, comments, pictures, files, copy, others, after } = removal;
  const remove = async () => {
    setBusy(true);
    try {
      const { left } = (await (await ask(`/api/database/tasks/${id}/remove`, post({ lines, comments, pictures, files, copy, others, after }))).json()) as Removed;
      toast(`Task ${id} is removed.${left ? ' Some of its files are busy in another program and go when lgtm starts again.' : ''}`);
      // Back would open a page that is gone.
      location.replace('#/');
    } catch (error) {
      setWrong(messageOf(error));
      if (error instanceof OutOfDate) await again();
      setBusy(false);
    }
  };
  return (
    <Sheet title={`Remove task ${id} for good?`} onClose={onClose}>
      <div className="space-y-4">
        <p className="break-words">{removal.title}</p>
        <Lines title={`This goes, ${bytesText(removal.bytes)} of files`} lines={goesOf(removal)} />
        {own.length > 0 && <Lines isWarning title={`This goes too, and only ${others ? 'these copies have' : 'this copy has'} ${own.length === 1 ? 'it' : 'them'}`} lines={own} />}
        <Lines title="This stays" lines={staysOf(id, removal)} />
        {after.length > 0 && <p className="break-words text-amber">{afterWords(after)}</p>}
        <p className="text-small text-soft">lgtm makes a backup of the database first. It holds no pictures and no other files.</p>
        {wrong && <p role="alert" className="break-words text-red">{wrong}</p>}
      </div>
      <div className="mt-6 flex justify-end gap-2">
        <Button data-first variant="outline" onClick={onClose}>Cancel</Button>
        <ActButton busy={busy} onClick={() => void remove()}>Remove task {id}</ActButton>
      </div>
    </Sheet>
  );
}

import { useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Button } from '@/components/ui/button.tsx';
import { messageOf, type Review, send } from '../api.ts';

/** The adviser writes its labels between two stars. Everything else is plain text. */
const Marked = ({ text }: { text: string }) => (
  <p className="max-w-[80ch] break-words whitespace-pre-line">
    {text.split(/\*\*(.+?)\*\*/).map((piece, i) => (i % 2 ? <strong key={i} className="font-medium">{piece}</strong> : piece))}
  </p>
);

/** A second look at a task that waits for you. It helps you choose and changes nothing by itself. */
export function Advice({ review, reload }: { review: Review; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const { advice } = review;
  const mayAsk = review.canRetry || review.yourTurn;
  if (!advice && !mayAsk) return null;
  const act = async (path: 'advice' | 'retry', body?: unknown) => {
    setBusy(path);
    try {
      await send('POST', `/api/tasks/${review.id}/${path}`, body);
      setProblem('');
    } catch (error) {
      setProblem(messageOf(error));
    }
    await reload();
    setBusy('');
  };
  const again = (text: string) => <Button variant="outline" size="sm" disabled={!!busy} onClick={() => act('advice')}>{text}</Button>;
  if (!advice) return <div>{again('Ask the adviser')}{problem && <p role="alert" className="mt-2 text-red">{problem}</p>}</div>;

  return (
    <section aria-label="Advice" className="space-y-3 rounded-lg bg-panel p-4">
      <h2 className="font-medium">The adviser</h2>
      <div role="status" className="space-y-2">
        {advice.kind === 'asked' && (advice.asksInTerminal
          ? <p className="text-amber">It asks for a permission in Orca first.</p>
          : advice.late ? <p>No answer after 2 minutes. You can decide without it.</p> : <p className="text-soft">Looks at the failed tries. This takes a few minutes.</p>)}
        {advice.kind === 'none' && <p>No advice. {advice.why}.</p>}
        {advice.kind === 'given' && <Marked text={advice.text} />}
      </div>
      {advice.kind !== 'asked' && mayAsk && (
        <div className="flex flex-wrap gap-2">
          {advice.kind === 'given' && review.canRetry && <ActButton busy={busy === 'retry'} onClick={() => act('retry', { why: `Follow the adviser. ${advice.text}` })}>Try again with this advice</ActButton>}
          {again('Ask again')}
        </div>
      )}
      {problem && <p role="alert" className="text-red">{problem}</p>}
    </section>
  );
}

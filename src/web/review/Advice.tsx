import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { isHere, messageOf, type Review, send } from '../api.ts';
import { ShowTaskTerminal } from '../ShowTerminal.tsx';

/** The adviser writes its labels between two stars. Everything else is plain text. */
export const Marked = ({ text, className = 'max-w-[80ch]' }: { text: string; className?: string }) => (
  <p className={`break-words whitespace-pre-line ${className}`}>
    {text.split(/\*\*(.+?)\*\*/).map((piece, i) => (i % 2 ? <strong key={i} className="font-medium">{piece}</strong> : piece))}
  </p>
);

/** A second look at a task that waits for you. It helps you choose and changes nothing by itself. */
export function Advice({ review, reload }: { review: Review; reload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const { advice } = review;
  const mayAsk = review.canRetry || review.yourTurn;
  if (!advice && !mayAsk) return null;
  const ask = async () => {
    setBusy(true);
    try {
      await send('POST', `/api/tasks/${review.id}/advice`);
      setProblem('');
    } catch (error) {
      setProblem(messageOf(error));
    }
    await reload();
    setBusy(false);
  };
  if (!advice) return <div><Button variant="outline" size="sm" disabled={busy} onClick={ask}>Ask the adviser</Button>{problem && <p role="alert" className="mt-2 text-red">{problem}</p>}</div>;

  return (
    <section aria-label="Advice" className="space-y-3 rounded-lg bg-panel p-4">
      <h2 className="text-label font-bold">The adviser</h2>
      <div role="status" className="space-y-2">
        {advice.kind === 'asked' && (advice.asksInTerminal
          ? <><p className="text-amber">It asks for a permission first.</p>{isHere() && <ShowTaskTerminal task={review.id} />}</>
          : advice.late ? <p>No answer after 2 minutes. You can decide without it.</p> : <p className="text-soft">Looks at the failed tries. This takes a few minutes.</p>)}
        {advice.kind === 'none' && <p>No advice. {advice.why}.</p>}
        {advice.kind === 'given' && <Marked text={advice.text} />}
      </div>
      {advice.kind !== 'asked' && mayAsk && <Button variant="ghost" size="sm" className="-ml-3" disabled={busy} onClick={ask}>Ask again</Button>}
      {problem && <p role="alert" className="text-red">{problem}</p>}
    </section>
  );
}

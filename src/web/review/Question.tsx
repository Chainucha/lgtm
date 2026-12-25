import { useId, useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { ask, messageOf, type Review, useKept } from '../api.ts';

const NOT_TOLD = 'Saved as a decision, but the terminal that asked could not be reached. It reads your answer when you tell it to go on.';

/** The answer goes to the terminal that asked, so you don't have to be at the computer. */
export function Question({ review, question, reload }: { review: Review; question: string; reload: () => Promise<void> }) {
  const [text, setText] = useKept(`answer.${review.id}.${question}`, '');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const box = useId();
  const answer = async (words: string) => {
    setBusy(true);
    try {
      const saved = await ask(`/api/tasks/${review.id}/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question, text: words }) });
      const { told } = (await saved.json()) as { told: boolean };
      setText('');
      setProblem(told ? '' : NOT_TOLD);
      if (told) await reload();
    } catch (error) {
      setProblem(messageOf(error));
    }
    setBusy(false);
  };
  return (
    <section aria-label="Question for you" className="max-w-2xl space-y-3 rounded-lg border border-amber bg-raised p-4">
      <p className="font-medium break-words whitespace-pre-line">{question}</p>
      {review.options.length > 0 && (
        <div className="flex flex-col gap-2">
          {review.options.map((option) => (
            <ActButton key={option} variant="outline" busy={busy} onClick={() => answer(option)} className="h-auto min-h-11 justify-start text-left whitespace-normal">{option}</ActButton>
          ))}
        </div>
      )}
      <div className="space-y-2">
        <label htmlFor={box} className="block text-soft">{review.options.length ? 'Or answer in your own words' : 'Your answer'}</label>
        <Textarea id={box} value={text} onChange={(event) => setText(event.target.value)} className="text-[16px]" />
        <ActButton busy={busy || !text.trim()} onClick={() => answer(text)} className="h-11">Send answer</ActButton>
      </div>
      {problem && <p role="alert" className="text-amber">{problem}</p>}
    </section>
  );
}

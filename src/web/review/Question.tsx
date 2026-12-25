import { useEffect, useRef, useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { ask, isHere, type Review, useKept } from '../api.ts';
import { ShowTaskTerminal } from '../ShowTerminal.tsx';
import { Bar } from './Bar.tsx';
import type { Sending } from './useSending.ts';

/** What became of a question that is gone from the page. */
type Gone = 'not told' | 'elsewhere';
type Answer = {
  /** The place of an option, or that you write your own words. */
  chosen: number | 'own' | null;
  choose: (chosen: number | 'own') => void;
  typed: string;
  type: (text: string) => void;
  /** What would be sent now. Empty while there is nothing to send. */
  words: string;
  send: (question: string) => void;
  gone: Gone | null;
};

/** An answer can't be taken back, so you choose first and send with a second press. */
export function useAnswer({ id, question, options }: Review, { run }: Sending, onSent: () => void): Answer {
  const [chosen, choose] = useState<Answer['chosen']>(null);
  const [typed, type] = useKept(`answer.${id}.${question}`, '');
  const [gone, setGone] = useState<Gone | null>(null);
  const last = useRef(question);
  const sent = useRef(false);
  useEffect(() => {
    if (question === last.current) return;
    if (question) setGone(null);
    else if (!sent.current) setGone('elsewhere');
    last.current = question;
    sent.current = false;
    choose(null);
  }, [question]);
  const own = !options.length || chosen === 'own';
  const words = own ? typed.trim() : typeof chosen === 'number' ? (options[chosen] ?? '') : '';
  return {
    chosen: own ? 'own' : chosen, choose, typed, type, words, gone,
    send: (about) => void run(async () => {
      sent.current = true;
      try {
        const saved = await ask(`/api/tasks/${id}/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: about, text: words }) });
        const { told } = (await saved.json()) as { told: boolean };
        type('');
        if (told) onSent();
        else setGone('not told');
      } catch (error) {
        sent.current = false;
        throw error;
      }
    }),
  };
}

const ROW = 'relative flex min-h-12 items-center gap-3 rounded-lg px-4 py-2.5';
/** The whole row is the radio button, so the arrow keys and the finger both work. */
function Option({ text, name, on, onChoose }: { text: string; name: string; on: boolean; onChoose: () => void }) {
  return (
    <label className={`${ROW} cursor-pointer ${on ? 'bg-lift' : 'bg-raised hover:bg-lift'}`}>
      <input type="radio" name={name} checked={on} onChange={onChoose} className="absolute inset-0 size-full cursor-pointer appearance-none rounded-lg border border-input outline-none checked:border-2 checked:border-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring" />
      <span aria-hidden className={`size-5 shrink-0 rounded-full ${on ? 'border-6 border-text' : 'border border-input'}`} />
      <span className="min-w-0 font-medium break-words">{text}</span>
    </label>
  );
}

export function Question({ review: { id, options }, question, answer, hasTerminal }: { review: Review; question: string; answer: Answer; hasTerminal: boolean }) {
  const { chosen, choose, typed, type } = answer;
  return (
    <section aria-label="Question for you" className="space-y-4">
      <div>
        <p className="text-label font-bold text-amber">Question</p>
        <h2 className="text-lead break-words whitespace-pre-line">{question}</h2>
      </div>
      {options.length > 0 && (
        <div role="radiogroup" aria-label="Your answer" className="space-y-2">
          {options.map((option, i) => <Option key={option} name={`answer ${id}`} text={option} on={chosen === i} onChoose={() => choose(i)} />)}
          <Option name={`answer ${id}`} text="Something else" on={chosen === 'own'} onChoose={() => choose('own')} />
        </div>
      )}
      {chosen === 'own' && <Textarea aria-label="Your answer in your own words" placeholder="Your answer" autoFocus={options.length > 0} rows={3} value={typed} onChange={(event) => type(event.target.value)} className="min-h-24" />}
      {isHere() && hasTerminal && <ShowTaskTerminal task={id} variant="ghost" className="-ml-3 text-soft" />}
    </section>
  );
}

export const AnswerBar = ({ question, answer, sending }: { question: string; answer: Answer; sending: Sending }) => (
  <Bar problem={sending.problem}>
    <ActButton size="lg" className="flex-1 sm:flex-none" busy={sending.busy || !answer.words} onClick={() => answer.send(question)}>Send answer</ActButton>
  </Bar>
);

const GONE: Record<Gone, string> = {
  'not told': 'Saved, but your terminal did not get it. It reads your answer when you tell it to go on.',
  elsewhere: 'This question was already answered in the terminal.',
};
export const GoneNote = ({ gone }: { gone: Gone }) => <p role="status" className={gone === 'elsewhere' ? 'text-soft' : 'text-amber'}>{GONE[gone]}</p>;

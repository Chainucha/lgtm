import { useEffect, useRef, useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { unheardWords } from '../../core/contest.ts';
import { Textarea } from '@/components/ui/textarea.tsx';
import { ask, isHere, type Review, useKept } from '../api.ts';
import { ShowTaskTerminal } from '../ShowTerminal.tsx';
import { Tick } from '../settings/fields.tsx';
import { contestIn } from '../work.ts';
import { Bar } from './Bar.tsx';
import type { Sending } from './useSending.ts';

type Answer = {
  /** The place of an option, or that you write your own words. */
  chosen: number | 'own' | null;
  choose: (chosen: number | 'own') => void;
  typed: string;
  type: (text: string) => void;
  /** What would be sent now. Empty while there is nothing to send. */
  words: string;
  /** The attempts of its contest that can hear the answer too, such as "the other attempt". Empty where there are none. */
  others: string;
  /** Which of them can't hear it now, in whole sentences. */
  unheard: string;
  forAll: boolean;
  setForAll: (on: boolean) => void;
  send: (question: string) => void;
  /** The question went away without an answer from this page. */
  isElsewhere: boolean;
};

/** An answer about the task is mostly true for every attempt, so they hear it unless you say no. */
export function othersOf({ id, contest, questionNumber }: Pick<Review, 'id' | 'contest' | 'questionNumber'>): Pick<Answer, 'others' | 'unheard'> {
  const others = (questionNumber !== undefined && contestIn({ contest })?.attempts.filter((one) => one.id !== id && one.state !== 'abandoned')) || [];
  return { others: others.length > 1 ? 'the other attempts' : others.length ? 'the other attempt' : '', unheard: unheardWords(others) };
}

/** An answer can't be taken back, so you choose first and send with a second press. */
export function useAnswer(review: Review, { run }: Sending, onSent: () => void): Answer {
  const { id, question, questionNumber: number, options } = review;
  const { others, unheard } = othersOf(review);
  const [forAll, setForAll] = useState(true);
  const [chosen, choose] = useState<Answer['chosen']>(null);
  const shown = number === undefined ? question : `${number}.${question}`;
  const [typed, type] = useKept(`answer.${id}.${shown}`, '');
  const [isElsewhere, setElsewhere] = useState(false);
  const last = useRef(shown);
  const sent = useRef(false);
  useEffect(() => {
    if (shown === last.current) return;
    setElsewhere(!shown && !sent.current);
    last.current = shown;
    sent.current = false;
    choose(null);
    setForAll(true);
  }, [shown]);
  const own = !options.length || chosen === 'own';
  const words = own ? typed.trim() : typeof chosen === 'number' ? (options[chosen] ?? '') : '';
  return {
    chosen: own ? 'own' : chosen, choose, typed, type, words, isElsewhere, others, unheard, forAll, setForAll,
    send: (about) => void run(async () => {
      sent.current = true;
      try {
        await ask(`/api/tasks/${id}/answer`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ question: about, number, text: words, forAll: others !== '' && forAll }) });
        type('');
      } catch (error) {
        sent.current = false;
        throw error;
      }
      // Only then the page knows the new message, and not one from an earlier answer.
    }).then((went) => went && onSent()),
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

export function Question({ review: { id, options, asker }, question, answer, hasTerminal }: { review: Review; question: string; answer: Answer; hasTerminal: boolean }) {
  const { chosen, choose, typed, type, others, unheard, forAll, setForAll } = answer;
  return (
    <section aria-label="Question for you" className="space-y-4">
      <div>
        <p className="text-label font-bold text-amber">{asker ? `Question from ${asker}` : 'Question'}</p>
        <h2 className="text-lead break-words whitespace-pre-line">{question}</h2>
      </div>
      {options.length > 0 && (
        <div role="radiogroup" aria-label="Your answer" className="space-y-2">
          {options.map((option, i) => <Option key={option} name={`answer ${id}`} text={option} on={chosen === i} onChoose={() => choose(i)} />)}
          <Option name={`answer ${id}`} text="Something else" on={chosen === 'own'} onChoose={() => choose('own')} />
        </div>
      )}
      {chosen === 'own' && <Textarea aria-label="Your answer in your own words" placeholder="Your answer" autoFocus={options.length > 0} rows={3} value={typed} onChange={(event) => type(event.target.value)} className="min-h-24" />}
      {others && <Tick at="all" label={`Also tell ${others}`} on={forAll} onChange={setForAll} />}
      {unheard && forAll && <p className="text-small text-amber">{unheard}</p>}
      {isHere() && hasTerminal && <ShowTaskTerminal task={id} variant="ghost" className="-ml-3 text-soft" />}
    </section>
  );
}

export const AnswerBar = ({ question, answer, sending }: { question: string; answer: Answer; sending: Sending }) => (
  <Bar problem={sending.problem}>
    <ActButton size="lg" className="@max-2xl:flex-1" busy={sending.busy || !answer.words} onClick={() => answer.send(question)}>Send answer</ActButton>
  </Bar>
);

export const ElsewhereNote = () => <p role="status" className="text-soft">This question was already answered.</p>;

/** Whether your chat was told. What stands between backticks is for you to copy. */
export const MessageWords = ({ message: { state, text } }: { message: NonNullable<Review['message']> }) => (
  <span className={state === 'problem' ? 'text-amber' : ''}>
    {text.split('`').map((words, i) => (i % 2 ? <code key={i} className="font-mono break-all text-text select-all">{words}</code> : words))}
  </span>
);

import { ActButton } from '@/components/ActButton.tsx';
import { Button } from '@/components/ui/button.tsx';
import { type Asking, ChangeList, useChanges } from '../review/Comments.tsx';
import { Question, useAnswer } from '../review/Question.tsx';
import type { Sending } from '../review/useSending.ts';
import { ALERT_TEXT } from '../words.ts';
import type { Attempt } from './rows.ts';

/** `titled`: nothing above it says which attempt it is. */
type Props = { attempt: Attempt; titled: boolean; sending: Sending; onAsk: (asking: Asking) => void; onAlone: () => void };

/** What one attempt does now, and what you can do about only this one. */
export function AttemptHead({ attempt, titled, sending, onAsk, onAlone }: Props) {
  const { id, question, questionNumber, yourTurn, canRetry, heldForDatabase, now, alert, decisions, contest } = attempt;
  const { letter, attempts } = contest!;
  const changes = useChanges(attempt);
  const answer = useAnswer(attempt, sending, () => {});
  return (
    <div className="space-y-3 rounded-lg bg-raised p-4">
      <div>
        <h2 className={titled ? 'text-lead' : 'sr-only'}>Attempt {letter}</h2>
        {!question && <p className={`break-words ${ALERT_TEXT[alert]}`}>{yourTurn ? attempts.find((one) => one.id === id)!.says : now}</p>}
      </div>
      {question && (
        <>
          <Question key={`${questionNumber}.${question}`} review={attempt} question={question} answer={answer} hasTerminal={false} />
          <ActButton busy={sending.busy || !answer.words} onClick={() => answer.send(question)}>Send answer</ActButton>
        </>
      )}
      {heldForDatabase && (
        <>
          <p className="text-soft">{canRetry && "If it doesn't need to change the database, let it try again on its page. The other attempts stay. "}Going on alone ends the other attempts.</p>
          <Button variant="outline" onClick={onAlone}>Go on with {letter} alone</Button>
        </>
      )}
      {canRetry && !heldForDatabase && <p className="text-soft">You can let it try again on its page.</p>}
      {changes.length > 0 && <ChangeList review={attempt} changes={changes} sending={sending} />}
      {yourTurn && <Button variant="outline" onClick={() => onAsk({ about: [...decisions.map(({ decision }) => decision.id), null] })}>Ask {letter} for a change</Button>}
    </div>
  );
}

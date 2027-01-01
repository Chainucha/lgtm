import type { TaskLine } from '../api.ts';
import { ALERT_TEXT } from '../words.ts';

/** One small line for each attempt, with what it does now. */
export const Attempts = ({ contest: { attempts } }: { contest: NonNullable<TaskLine['contest']> }) => (
  <ul aria-label="Attempts" className="text-[13px] leading-[18px] text-soft">
    {attempts.map(({ id, letter, says, alert }) => <li key={id} className="truncate"><span className="font-medium text-text">{letter}</span> <span className={alert === 'grey' ? '' : ALERT_TEXT[alert]}>{says}</span></li>)}
  </ul>
);

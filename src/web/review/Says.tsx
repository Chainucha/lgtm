import type { ReactNode } from 'react';
import type { Difference } from '../../core/proof.ts';
import type { Shown } from '../api.ts';
import { count } from '../words.ts';
import { BEFORE, boxesIn, type Look, olderNotes, sawText } from './look.ts';
import { useMarks } from './Marks.tsx';
import { Words } from './Words.tsx';

type Props = {
  looks: Look[];
  at: number;
  /** The task does not need you now, so nothing here is an alarm. */
  calm: boolean;
  /** On the board the claims stand in a frame of their own, and the one of lgtm says that it did not see the real page. */
  onBoard: boolean;
  /** What lgtm saw itself. */
  children?: ReactNode;
};

/** Whose picture it is, and what the worker says about the look that shows. All of them take the room of the longest, so the picture below stays in its place. */
export const Says = ({ looks, at, calm, onBoard, children }: Props) => (
  <div className="empty:hidden">
    {(!onBoard || looks.some(isTheirs)) && (
      <div className="grid">
        {looks.map((look, i) => (
          <div key={look.key} data-says={i === at && !onBoard ? '' : undefined} className={`min-w-0 [grid-area:1/1] ${i === at ? '' : 'invisible'}`}>
            {!onBoard && <OneSays look={look} calm={calm} />}
            {isTheirs(look) && <p className="text-small text-soft">Picture made by the worker.{!onBoard && ' lgtm did not see the real page.'}</p>}
          </div>
        ))}
      </div>
    )}
    {children}
  </div>
);

const isTheirs = ({ byWorker, pictures }: Look) => byWorker && pictures.length > 0;
export const ClaimMark = () => <span className="rounded-sm bg-panel px-1.5 text-small font-normal text-soft">Claim, not proof</span>;

const OneSays = ({ look: { says }, calm }: { look: Look; calm: boolean }) =>
  says ? (
    <>
      <p className="flex items-center gap-2 text-small text-soft">Worker says<ClaimMark /></p>
      <Words text={says.text} cut="line-clamp-3" />
    </>
  ) : <p className={calm ? 'text-soft' : 'text-amber'}>The worker did not say what changed.</p>;

/** What lgtm saw itself on a page, compared with the older look `against`. */
export function Saw({ shown, difference, against, calm }: { shown: Shown; difference: Difference | null; against: string; calm: boolean }) {
  const [marksOn] = useMarks();
  const saw = sawText(difference, shown.says ?? null, shown.cutOff);
  const marked = marksOn ? boxesIn(difference).length : 0;
  const tone = (alarm: boolean) => `text-small break-words ${alarm && !calm ? 'text-amber' : 'text-soft'}`;
  return (
    <>
      {saw && (
        <p data-saw className={tone(saw.doubt)}>
          {saw.text} Compared with {against === BEFORE ? 'before' : 'the last try'}.
          {marked > 0 && <span className="sr-only"> {count(marked, 'area')} {marked === 1 ? 'is' : 'are'} marked.</span>}
        </p>
      )}
      {olderNotes(shown).map(({ text, isNew }) => <Words key={text} text={text} cut="line-clamp-2" className={tone(!isNew)} />)}
    </>
  );
}

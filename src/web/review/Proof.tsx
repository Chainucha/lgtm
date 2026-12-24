import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { messageOf, type Review, send, type Shown } from '../api.ts';
import { splitDecision } from '../words.ts';
import { Compare, type Start } from './Compare.tsx';
import { type Comparison, comparisons, isPick, pickedKey, pictureOf, UNDO } from './look.ts';

type Judged = Review['decisions'][number];
type Props = { judged: Judged; review: Review; reload: () => Promise<void>; goOn: (label: string) => void };

const NOTHING = 'Nobody pointed at a test or a page for this. Only the worker says it is done. Try it yourself, or ask for proof in a comment.';

function Tests({ tests, calm }: { tests: Shown[]; calm: boolean }) {
  const passed = tests.filter(({ result }) => result === 'passed');
  const others = tests.filter(({ result }) => result !== 'passed');
  const all = passed.length === 1 ? 'It passed.' : passed.length === 2 ? 'Both passed.' : 'All passed.';
  return (
    <>
      {others.map(({ what, note, result }) => (
        <div key={what}>
          <p>Test <span className="font-medium break-words">{what}</span></p>
          <p className={`break-words whitespace-pre-wrap ${calm ? 'text-soft' : result === 'failed' ? 'text-red' : 'text-amber'}`}>{note}</p>
        </div>
      ))}
      {passed.length > 0 && (
        <div>
          <p>{others.length ? `${passed.length} more passed when lgtm ran ${passed.length === 1 ? 'it' : 'them'}.` : `lgtm ran ${passed.length} ${passed.length === 1 ? 'test' : 'tests'} for this. ${all}`}</p>
          <details className="text-soft">
            <summary>Show the {passed.length === 1 ? 'test' : 'tests'}</summary>
            <ul className="space-y-1 py-1 pl-4">{passed.map(({ what }) => <li key={what} className="break-words">{what}</li>)}</ul>
          </details>
        </div>
      )}
    </>
  );
}

function Looks({ comparison, picked, open }: { comparison: Comparison; picked: string | null; open: (start: Start) => void }) {
  const { kind, looks, same } = comparison;
  const choice = looks.length > 1;
  return (
    <div className="space-y-3">
      <ul className={choice ? 'grid grid-cols-2 gap-3 sm:grid-cols-3' : ''}>
        {looks.map((look, i) => {
          const picture = pictureOf(look, 'desktop') ?? look.pictures[0];
          return (
            <li key={look.key} className="space-y-1">
              {picture ? (
                <button type="button" onClick={() => open({ at: i, way: 'flip' })} className={`block w-full cursor-zoom-in overflow-hidden rounded-md border border-line focus-visible:outline-2 focus-visible:outline-ring ${choice ? '' : 'max-w-md'}`}>
                  <img src={picture.src} width={picture.width} height={picture.height} alt={`${look.key} ${look.name}`} className="aspect-[4/3] w-full object-cover object-left-top" />
                </button>
              ) : <p className="text-amber">{look.note || `No picture of ${look.key}`}</p>}
              {choice && <p className="text-[13px] break-words">{look.key}{look.name && <span className="text-soft"> {look.name}</span>}{picked === look.key && <span className="text-soft">, your pick</span>}</p>}
            </li>
          );
        })}
      </ul>
      {same && <p className="text-soft">It looks exactly the same as before.</p>}
      {choice && !same && <Button variant="outline" size="sm" onClick={() => open({ at: kind === 'before' ? 1 : 0 })}>{kind === 'before' ? 'Compare before and after' : `Compare ${looks.length} versions`}</Button>}
    </div>
  );
}

/** What lgtm saw for one decision. */
export function Proof({ judged, review, reload, goOn }: Props) {
  const [open, setOpen] = useState<{ comparison: Comparison; start: Start } | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const calm = !review.yourTurn && !review.canRetry;
  if (!judged.shows.length) return calm ? null : <p className="text-soft">{NOTHING}</p>;

  const { id, text } = judged.decision;
  const pick = review.comments.findLast((comment) => comment.decision === id && !comment.sent && isPick(comment.text));
  const pickedIn = ({ kind }: Comparison) => (!pick ? null : kind === 'versions' ? pickedKey(pick.text) : pick.text === UNDO ? 'Before' : null);
  const choose = async (comment: string, label: string) => {
    setBusy(true);
    try {
      if (pick) await send('DELETE', `/api/tasks/${review.id}/comments/${pick.id}`);
      await send('POST', `/api/tasks/${review.id}/comments`, { decision: id, text: comment });
      setProblem('');
    } catch (error) {
      setProblem(messageOf(error));
    }
    setOpen(null);
    await reload();
    setBusy(false);
    goOn(label);
  };

  const tests = judged.shows.filter(({ kind }) => kind === 'test');
  const pages = judged.shows.filter(({ kind }) => kind !== 'test');
  return (
    <div className="space-y-4">
      {tests.length > 0 && <Tests tests={tests} calm={calm} />}
      {pages.filter(({ note }) => note).map(({ what, name, note, result }) => (
        <p key={what} className={`break-words ${calm ? 'text-soft' : result === 'failed' ? 'text-red' : 'text-amber'}`}>{name ?? what}: {note}</p>
      ))}
      {comparisons(judged.shows).map((comparison) => (
        <div key={comparison.id} className="space-y-2">
          {comparison.kind !== 'versions' && <p>Page <span className="font-medium break-words">{comparison.title}</span></p>}
          <Looks comparison={comparison} picked={pickedIn(comparison)} open={(start) => setOpen({ comparison, start })} />
        </div>
      ))}
      {review.site && pages.filter(({ kind }) => kind === 'page').map(({ what }) => (
        <a key={what} href={new URL(what, review.site!.address).href} target="_blank" rel="noreferrer" className="inline-block rounded-md text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">Open {what}</a>
      ))}
      {problem && <p role="alert" className="text-red">{problem}</p>}
      {open && (
        <Compare
          comparison={open.comparison}
          title={splitDecision(text).title}
          start={open.start}
          outOfDate={judged.outOfDate}
          mayPick={review.yourTurn}
          picked={pickedIn(open.comparison)}
          busy={busy}
          onPick={(comment, label) => void choose(comment, label)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

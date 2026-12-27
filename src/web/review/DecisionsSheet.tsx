import { Check } from 'lucide-react';
import type { ReactNode } from 'react';
import type { Review } from '../api.ts';
import { BLOCK } from '../shell/Blocks.tsx';
import { Sheet } from '../shell/Sheet.tsx';
import { count, isProven, provenLine } from '../words.ts';
import { idOf, readDecisions } from './decided.ts';
import { DecisionTree, DecisionWords } from './DecisionTree.tsx';
import { decisionsIn, type Stop, yesesOf } from './stops.ts';
import type { Walk } from './useWalk.ts';
import { VerdictText } from './Verdict.tsx';

type Props = { review: Review; walk: Walk; changes: number; titled?: boolean };

export const DecisionsSheet = ({ onClose, ...props }: Props & { onClose: () => void }) => (
  <Sheet title={`All decisions, ${provenLine(props.review.decisions).toLowerCase()}`} onClose={onClose}><DecisionsMap {...props} titled onGo={onClose} /></Sheet>
);

/** All that this review is about, as blocks. A tap goes to its stop. */
export function DecisionsMap({ review, walk, changes, titled = false, onGo }: Props & { onGo?: () => void }) {
  const { tops, isTree } = readDecisions(review.decisions);
  const calm = !review.yourTurn && !review.canRetry;
  const goTo = (stop: Stop | undefined) => {
    if (stop) walk.go(stop);
    onGo?.();
  };
  const block = (stop: Stop | undefined, children: ReactNode) => (
    <button
      type="button"
      aria-current={stop === walk.stop}
      onClick={() => goTo(stop)}
      className={`${BLOCK} flex min-h-11 w-full cursor-pointer gap-2 px-3 py-2 text-left hover:bg-lift focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring ${stop === walk.stop ? 'border-text ring-1 ring-text ring-inset' : 'border-input'}`}
    >
      {children}
    </button>
  );
  const others = walk.stops.filter(({ shows }) => shows === 'part' || shows === 'all');
  return (
    <>
      <DecisionTree
        title={titled ? review.title : undefined}
        tops={tops}
        draw={(one) => block(
          walk.stops.find((stop) => decisionsIn(stop).includes(idOf(one))),
          <DecisionWords branch={one} numbered={isTree} looked={review.yourTurn && walk.seen.has(idOf(one))}>
            {!isProven(one.item) && <span className="mt-0.5 block text-small"><VerdictText {...one.item} calm={calm} /></span>}
          </DecisionWords>,
        )}
      />
      {others.length > 0 && (
        <section className={`space-y-2 ${titled ? 'mt-6' : ''}`}>
          <h3 className="text-label font-bold">Then your yes</h3>
          {others.map((stop) => (
            <div key={stop.key}>
              {block(stop, (
                <>
                  <span className="min-w-0 flex-1 break-words">
                    {stop.shows === 'part' && <><span className="block text-small text-amber">High risk</span>{yesesOf(review).find(({ id }) => id === stop.part)?.name}</>}
                    {stop.shows === 'all' && (changes ? `${count(changes, 'change')} to send` : others.length > 1 ? 'Everything else' : 'The whole task')}
                  </span>
                  {walk.passed(stop) && <Check aria-label="Approved" className="mt-0.5 size-4 shrink-0 text-soft" />}
                </>
              ))}
            </div>
          ))}
        </section>
      )}
    </>
  );
}

import { CircleDashed, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import type { EvidenceBoard as Board } from './evidence.ts';
import { Comparisons, isCalm, type ProofProps, Tests } from './Proof.tsx';
import { ClaimMark } from './Says.tsx';
import { Words } from './Words.tsx';

type FrameProps = { name: string; /** Its words are the worker's. */ claim?: boolean; /** Its column and rows on a computer. */ place?: string; children: ReactNode };

function Frame({ name, claim = false, place = 'lg:col-start-1', children }: FrameProps) {
  return (
    <section aria-label={name} data-frame={name} className={`min-w-0 space-y-2 rounded-lg bg-raised px-4 py-3 sm:space-y-3 ${place}`}>
      <p className="flex flex-wrap items-center gap-x-2 text-label font-bold">{name}{claim && <ClaimMark />}</p>
      {children}
    </section>
  );
}

/** Fills a frame that has no proof. */
const None = ({ text, loud }: { text: string; loud: boolean }) => <p className={`flex gap-2 ${loud ? 'text-amber' : 'text-soft'}`}><CircleDashed aria-hidden className="mt-0.5 size-4 shrink-0" /><span className="min-w-0 break-words">{text}</span></p>;

const PICTURES = 'lg:col-start-2 lg:row-start-1';

/**
 * The evidence for one decision in four frames, so you see what lgtm saw itself and what is only a claim.
 * Below 1024 px they stand under each other. From there the frames with words stand at the left, and a frame with pictures has the rest of the width.
 */
export function EvidenceBoard({ board: { kind, saw, says, left }, asked, ...proof }: ProofProps & { board: Board; asked: ReactNode }) {
  const calm = isCalm(proof.review);
  const [sawPictures, saysPictures] = [saw.comparisons.length > 0, says.comparisons.length > 0];
  const both = sawPictures && saysPictures;
  return (
    <section aria-label={`Evidence for a ${kind === 'ui change' ? 'UI change' : kind}`} data-board className={`grid grid-cols-1 gap-2 sm:gap-3 lg:grid-cols-[15rem_minmax(0,1fr)] lg:items-start ${both ? 'lg:grid-rows-[auto_1fr_auto]' : 'lg:grid-rows-[auto_auto_1fr]'}`}>
      <Frame name="You asked">{asked}</Frame>
      <Frame name="lgtm saw" {...(sawPictures && { place: `${PICTURES} ${both ? 'lg:row-span-2' : 'lg:row-span-3'}` })}>
        {saw.none ? <None text={saw.none} loud={!calm} /> : proof.judged.outOfDate && <p className={calm ? 'text-soft' : 'text-amber'}>This is from before the code changed.</p>}
        {sawPictures && <div className="space-y-6"><Comparisons {...proof} shown={saw.comparisons} onBoard /></div>}
        {saw.tests.length > 0 && <Tests tests={saw.tests} calm={calm} within />}
      </Frame>
      <Frame name="Worker says" claim={!says.none || saysPictures} {...(saysPictures && { place: both ? 'lg:col-start-2 lg:row-start-3' : `${PICTURES} lg:row-span-3` })}>
        {saysPictures && <div className="space-y-6"><Comparisons {...proof} shown={says.comparisons} onBoard /></div>}
        {says.none ? <None text={says.none} loud={!calm} /> : (
          <ul data-says className="space-y-2">
            {says.claims.map(({ key, name, says: claim }) => (
              <li key={key}>
                {(key || name) && <p className="text-small break-words text-soft">{[key, name].filter(Boolean).join(', ')}</p>}
                {claim ? <Words text={claim.text} cut="line-clamp-3" /> : <p className={calm ? 'text-soft' : 'text-amber'}>The worker did not say what changed.</p>}
              </li>
            ))}
          </ul>
        )}
      </Frame>
      <Frame name="Not done and risks">
        {left.none && <None text={left.none} loud={false} />}
        {left.said.length > 0 && (
          <div>
            <p className="flex flex-wrap items-center gap-x-2 text-small text-soft">Worker says<ClaimMark /></p>
            <ul className="space-y-1">{left.said.map((text) => <li key={text}><Words text={text} cut="line-clamp-3" /></li>)}</ul>
          </div>
        )}
        {left.risks.length > 0 && (
          <div>
            <p className="text-small text-soft">lgtm found</p>
            <ul className="space-y-1">
              {left.risks.map((text) => <li key={text} className="flex gap-2"><TriangleAlert aria-hidden className={`mt-0.5 size-4 shrink-0 ${calm ? 'text-soft' : 'text-amber'}`} /><span className="min-w-0 break-words">{text}</span></li>)}
            </ul>
          </div>
        )}
      </Frame>
    </section>
  );
}

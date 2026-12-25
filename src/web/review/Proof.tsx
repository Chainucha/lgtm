import { CircleCheck, CircleDashed, Columns2, OctagonAlert } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Choice } from '@/components/Choice.tsx';
import { Button } from '@/components/ui/button.tsx';
import { isHere, type Picture, type Review, send, type Shown } from '../api.ts';
import { useArrows } from '../shell/letterKeys.ts';
import { useMedia } from '../shell/useMedia.ts';
import { splitDecision } from '../words.ts';
import { Compare, type Start } from './Compare.tsx';
import { type Comparison, comparisons, isPick, type Look, pickedIn, pictureOf, step } from './look.ts';
import type { Sending } from './useSending.ts';

export type Judged = Review['decisions'][number];
const ASK = 'Show proof for this: a test, or a picture of the page.';
const TESTS = 5;

/** What you chose for this decision, but did not send yet. */
export const pickOf = (review: Review, { decision }: Judged) => review.comments.findLast((comment) => comment.decision === decision.id && !comment.sent && isPick(comment.text));

/** The versions of a design to choose from, and the one you picked. */
export function versionsOf(review: Review, judged: Judged) {
  const versions = comparisons(judged.shows).find(({ kind }) => kind === 'versions');
  const picked = pickOf(review, judged);
  return versions && { ...versions, picked: picked ? pickedIn(versions, picked.text) : null };
}

/** A choice between versions is a comment for the worker. A new one takes the place of the last. */
export async function savePick(review: Review, judged: Judged, text: string): Promise<void> {
  const last = pickOf(review, judged);
  if (last) await send('DELETE', `/api/tasks/${review.id}/comments/${last.id}`);
  await send('POST', `/api/tasks/${review.id}/comments`, { decision: judged.decision.id, text });
}

type Props = {
  review: Review;
  judged: Judged;
  /** The version that shows. It stands outside, because the button at the bottom names it. */
  at: number;
  onLook: (at: number) => void;
  onPick: (text: string, label: string) => void;
  sending: Sending;
  /** Stands beside the name of a version. */
  aside?: ReactNode;
  /** It stands in a block already. */
  within?: boolean;
};

/** What lgtm saw for one decision: pictures first, because they say the most. */
export function Proof({ review, judged, at, onLook, onPick, sending, aside, within = false }: Props) {
  const [open, setOpen] = useState<(Start & { comparison: Comparison }) | null>(null);
  const calm = !review.yourTurn && !review.canRetry;
  if (!judged.shows.length) return <NoProof review={review} judged={judged} calm={calm} sending={sending} />;

  const tests = judged.shows.filter(({ kind }) => kind === 'test');
  const pages = judged.shows.filter(({ kind }) => kind !== 'test');
  const pick = pickOf(review, judged);
  const pickedOf = (comparison: Comparison) => (pick ? pickedIn(comparison, pick.text) : null);
  return (
    <div className="space-y-6">
      {judged.outOfDate && <p className={calm ? 'text-soft' : 'text-amber'}>The code changed after lgtm looked at this.</p>}
      {comparisons(judged.shows).map((comparison) => {
        const show = (index: number, way: Start['way'] = 'flip') => setOpen({ comparison, at: index, way });
        return comparison.kind === 'versions'
          ? <Versions key={comparison.id} comparison={comparison} at={at} onLook={onLook} picked={pickedOf(comparison)} onOpen={show} aside={aside} keys={!within} />
          : <Page key={comparison.id} comparison={comparison} picked={pickedOf(comparison)} onOpen={show} keys={!within} />;
      })}
      {pages.filter(({ note, pictures }) => note && pictures.length > 0).map(({ what, name, note, result }) => (
        <p key={what} className={`break-words ${calm ? 'text-soft' : result === 'failed' ? 'text-red' : 'text-amber'}`}>{name ?? what}: {note}</p>
      ))}
      {tests.length > 0 && <Tests tests={tests} calm={calm} within={within} />}
      {/* On another device this address opens nothing. */}
      {isHere() && review.site && pages.filter(({ kind }) => kind === 'page').map(({ what }) => (
        <Button key={what} asChild variant="link" className="-ml-4"><a href={new URL(what, review.site!.address).href} target="_blank" rel="noreferrer">Open {what} on the live site</a></Button>
      ))}
      {open && (
        <Compare
          comparison={open.comparison}
          title={splitDecision(judged.decision.text).title}
          start={open}
          outOfDate={judged.outOfDate}
          mayPick={review.yourTurn}
          picked={pickedOf(open.comparison)}
          busy={sending.busy}
          onPick={(text, label) => {
            setOpen(null);
            onPick(text, label);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

const pictureAt = (look: Look, size: Picture['size']) => pictureOf(look, size) ?? look.pictures[0];

/** Pictures that take each other's place. All of them are on the page, so a change does not blink. */
function Shot({ looks, at, size, onOpen, first }: { looks: Look[]; at: number; size: Picture['size']; onOpen: () => void; first: boolean }) {
  const look = looks[at]!;
  const mark = first ? { 'data-proof': '' } : {};
  if (!pictureAt(look, size)) return <p {...mark} className="flex h-[calc(var(--room,40dvh)-var(--above,0rem))] min-h-60 items-center justify-center rounded-lg border border-line p-6 text-center text-amber">No picture. {look.note}</p>;
  return (
    <button {...mark} type="button" aria-label={`See all of ${[look.key, look.name].filter(Boolean).join(', ')}`} onClick={onOpen} className="grid max-h-[max(15rem,var(--room,40dvh)-var(--above,0rem))] w-full max-sm:[@media(height<45rem)]:max-h-60 cursor-zoom-in content-start overflow-hidden rounded-lg border border-line bg-well focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
      {looks.map((one, i) => {
        const picture = pictureAt(one, size);
        return picture && <img key={one.key} src={picture.src} width={picture.width} height={picture.height} alt="" className={`[grid-area:1/1] h-auto w-full ${picture.size === 'phone' ? 'mx-auto max-w-[390px]' : ''} ${i === at ? '' : 'invisible'}`} />;
      })}
    </button>
  );
}

const SIZES: { value: Picture['size']; text: string }[] = [{ value: 'desktop', text: 'Computer' }, { value: 'phone', text: 'Phone' }];

/** A phone shows what a phone would see. Elsewhere you choose. */
function useSize(looks: Look[]) {
  const wide = useMedia('(min-width: 640px)');
  const [size, setSize] = useState<Picture['size']>('desktop');
  const both = looks.some((look) => pictureOf(look, 'phone') && pictureOf(look, 'desktop'));
  return { size: wide ? size : 'phone', switcher: wide && both && <Choice label="Width" value={size} onChange={setSize} options={SIZES} /> } as const;
}

function Page({ comparison: { kind, looks, same, title }, picked, onOpen, keys }: Pick<VersionsProps, 'comparison' | 'picked' | 'onOpen' | 'keys'>) {
  const [at, setAt] = useState(looks.length - 1);
  const { size, switcher } = useSize(looks);
  const turns = kind === 'before' && !same;
  useArrows(keys && turns ? (by) => setAt(step(at, by, looks.length)) : null);
  return (
    <div className="space-y-3">
      <Shot looks={looks} at={at} size={size} onOpen={() => onOpen(at)} first />
      {/* Under the picture, so the picture starts high and the switch is near the thumb. */}
      {(turns || switcher) && (
        <div className="flex flex-wrap gap-3">
          {turns && <Choice label="Before and after" className="max-sm:w-full" value={at} onChange={setAt} options={looks.map(({ key }, i) => ({ value: i, text: key }))} />}
          {switcher}
        </div>
      )}
      <p className="text-small break-words text-soft">
        {title.startsWith('/') ? `Page ${title}` : title}. {same && 'It looks exactly the same as before. '}{picked ? 'You keep the old one.' : 'Press to see all of it.'}
      </p>
    </div>
  );
}

type VersionsProps = { comparison: Comparison; at: number; onLook: (at: number) => void; picked: string | null; onOpen: (at: number, way?: Start['way']) => void; aside: ReactNode; /** The arrow keys go through them. */ keys: boolean };

/** The small pictures are the switch, so you see all versions at once and one of them large. */
function Versions({ comparison: { looks }, at, onLook, picked, onOpen, aside, keys }: VersionsProps) {
  const { size, switcher } = useSize(looks);
  const wide = useMedia('(min-width: 1024px)');
  useArrows(keys ? (by) => onLook(step(at, by, looks.length)) : null);
  const shown = looks[at]!;
  return (
    <div className="space-y-3 lg:[--above:7rem]">
      <div data-proof role="group" aria-label="Versions" className="-mx-1 -mt-1 mb-2 grid auto-cols-[minmax(4rem,1fr)] grid-flow-col gap-2 overflow-x-auto p-1">
        {looks.map((look, i) => {
          const picture = pictureAt(look, size);
          return (
            <button key={look.key} type="button" aria-pressed={i === at} aria-label={[look.key, look.name].filter(Boolean).join(', ')} onClick={() => onLook(i)} className={`relative h-[74px] cursor-pointer overflow-hidden rounded-md bg-well sm:h-30 ${i === at ? 'outline-2 outline-text' : 'opacity-70 hover:opacity-100'} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring`}>
              {picture && <img src={picture.src} alt="" className="size-full object-cover object-left-top" />}
              <span className="absolute bottom-1 left-1 flex size-6 items-center justify-center rounded-sm bg-header text-small text-text">{look.key}</span>
            </button>
          );
        })}
      </div>
      <Shot looks={looks} at={at} size={size} onOpen={() => onOpen(at)} first={false} />
      <div className="flex min-h-11 items-center gap-3">
        <p aria-live="polite" className="min-w-0 flex-1 break-words">{[shown.key, shown.name].filter(Boolean).join(', ')}{picked === shown.key && <span className="text-soft">. Your pick</span>}</p>
        {switcher}
        {wide && <Button variant="outline" onClick={() => onOpen(at, 'side')}><Columns2 aria-hidden />Compare side by side</Button>}
        {aside}
      </div>
    </div>
  );
}

const TEST = {
  passed: { Icon: CircleCheck, tone: 'text-soft', text: 'Passed when lgtm ran it' },
  failed: { Icon: OctagonAlert, tone: 'text-red', text: 'This test failed' },
  missing: { Icon: CircleDashed, tone: 'text-amber', text: 'lgtm did not see this test' },
};

/** The names show at once, because they say what was proven. */
export function Tests({ tests, calm, within = false }: { tests: Shown[]; calm: boolean; within?: boolean }) {
  const [all, setAll] = useState(false);
  // What did not pass comes first.
  const sorted = [...tests].sort((a, b) => Number(a.result === 'passed') - Number(b.result === 'passed'));
  const more = all ? 0 : sorted.length - TESTS;
  return (
    <div className="space-y-2">
      <ul data-proof className="space-y-2">
        {(more > 0 ? sorted.slice(0, TESTS) : sorted).map(({ what, result, note }) => {
          const { Icon, tone, text } = TEST[result];
          const colour = calm ? 'text-soft' : tone;
          return (
            <li key={what} className={`flex gap-3 ${within ? '' : 'rounded-lg bg-raised px-4 py-3'}`}>
              <Icon aria-hidden className={`mt-0.5 size-5 shrink-0 ${colour}`} />
              <div className="min-w-0 flex-1">
                <p className="break-words">{what}</p>
                <p className={`text-small break-words whitespace-pre-wrap ${colour}`}>{note || text}</p>
              </div>
            </li>
          );
        })}
      </ul>
      {more > 0 && <Button variant="ghost" className="-ml-4 h-11 text-soft" onClick={() => setAll(true)}>Show {more} more</Button>}
    </div>
  );
}

function NoProof({ review, judged: { decision }, calm, sending: { busy, run } }: Pick<Props, 'review' | 'judged' | 'sending'> & { calm: boolean }) {
  const asked = review.comments.some((comment) => comment.decision === decision.id && !comment.sent && comment.text === ASK);
  return (
    <div className="space-y-4">
      <div data-proof className={`flex min-h-40 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed p-4 text-center ${calm ? 'border-input text-soft' : 'border-amber text-amber'}`}>
        <CircleDashed aria-hidden className="size-6" />
        <p className="text-lead">No proof</p>
        <p className="text-soft">Only the worker says this is done.</p>
      </div>
      {review.summary && (
        <div>
          <p className="text-small text-soft">The worker’s words</p>
          <p className="line-clamp-4 break-words text-soft">{review.summary.why}</p>
        </div>
      )}
      {review.yourTurn && !asked && <ActButton variant="outline" size="lg" className="w-full" busy={busy} onClick={() => void run(() => send('POST', `/api/tasks/${review.id}/comments`, { decision: decision.id, text: ASK }))}>Ask for proof</ActButton>}
    </div>
  );
}

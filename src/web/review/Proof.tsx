import { Bot, CircleCheck, CircleDashed, Eye, OctagonAlert } from 'lucide-react';
import { useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Button } from '@/components/ui/button.tsx';
import { isHere, type Review, send, type Shown } from '../api.ts';
import { splitDecision } from '../words.ts';
import { Compare, type Start } from './Compare.tsx';
import { looksOfNow, placeOf } from './evidence.ts';
import { type Comparison, comparisons, isPick, pickedIn } from './look.ts';
import { Page, Steps, Versions } from './Pictures.tsx';
import type { Sending } from './useSending.ts';
import { VerdictText } from './Verdict.tsx';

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

export type ProofProps = {
  review: Review;
  judged: Judged;
  /** The version that shows. It stands outside, because the button at the bottom names it. */
  at: number;
  onLook: (at: number) => void;
  onPick: (text: string, label: string) => void;
  sending: Sending;
};

/** The task does not need you now, so nothing about it is an alarm. */
export const isCalm = ({ yourTurn, canRetry }: Review) => !yourTurn && !canRetry;

/** What a fresh agent wrote about a decision that no test can show. It is an opinion with a reason, so nothing here calls it proof. */
export function Ruled({ judged: { verdict, outOfDate, ruling }, calm, within = false }: { judged: Judged; calm: boolean; within?: boolean }) {
  return (
    <section aria-label="What an agent judged" data-proof className={`flex gap-3 ${within ? '' : 'rounded-lg bg-raised px-4 py-3'}`}>
      <Bot aria-hidden className="mt-0.5 size-5 shrink-0 text-soft" />
      <div className="min-w-0 flex-1 space-y-1">
        <p><VerdictText verdict={verdict} outOfDate={outOfDate} calm={calm} /></p>
        {ruling && <p className="break-words whitespace-pre-wrap">{ruling.says}</p>}
        <p className="text-small text-soft">{ruling ? 'A fresh agent looked at the finished work and wrote this. lgtm did not prove it.' : 'A fresh agent looks at it after the checks.'}</p>
      </div>
    </section>
  );
}

/** What lgtm saw for one decision: pictures first, because they say the most. `within`: it stands in a block already. */
export function Proof({ within = false, ...props }: ProofProps & { within?: boolean }) {
  const { review, judged, sending } = props;
  const calm = isCalm(review);
  if (!judged.shows.length && judged.decision.mine) {
    return (
      <div data-proof className="flex min-h-40 flex-col items-center justify-center gap-1 rounded-lg border-2 border-dashed border-input p-4 text-center">
        <Eye aria-hidden className="size-6" />
        <p className="text-lead">Yours to judge</p>
        <p className="text-soft">Only you can say whether this is right. Try it yourself.</p>
      </div>
    );
  }
  if (judged.decision.judge && !judged.shows.length) return <Ruled judged={judged} calm={calm} within={within} />;
  if (!judged.shows.length) return <NoProof review={review} judged={judged} calm={calm} sending={sending} />;

  const tests = judged.shows.filter(({ kind }) => kind === 'test');
  return (
    <div className="space-y-6">
      {judged.decision.judge && <Ruled judged={judged} calm={calm} within={within} />}
      {judged.outOfDate && <p className={calm ? 'text-soft' : 'text-amber'}>The code changed after lgtm looked at this.</p>}
      <Comparisons {...props} shown={comparisons(judged.shows)} />
      {tests.length > 0 && <Tests tests={tests} calm={calm} within={within} />}
      <LiveLinks review={review} judged={judged} />
    </div>
  );
}

/** On another device this address opens nothing. */
export const LiveLinks = ({ review: { site }, judged }: Pick<ProofProps, 'review' | 'judged'>) =>
  isHere() && site && judged.shows.filter(({ kind }) => kind === 'page').map(({ what }) => (
    <Button key={what} asChild variant="link" className="-ml-4"><a href={new URL(what, site.address).href} target="_blank" rel="noreferrer">Open {what} on the live site</a></Button>
  ));

/** Some or all pictures of a decision, each with its large view. The large view has the names, also where `shown` has none. */
export function Comparisons({ review, judged, at, onLook, onPick, sending, shown, onBoard = false }: ProofProps & { shown: Comparison[]; onBoard?: boolean }) {
  // It keeps the pictures it was opened with, because newer work can have fewer.
  const [open, setOpen] = useState<(Start & { comparison: Comparison }) | null>(null);
  const calm = isCalm(review);
  const all = comparisons(judged.shows);
  const pick = pickOf(review, judged);
  const pickedOf = (comparison: Comparison) => (pick ? pickedIn(comparison, pick.text) : null);
  return (
    <>
      {shown.map((comparison) => {
        const common = { calm, onBoard, titled: all.length > 1, picked: pickedOf(comparison), onOpen: (start: Start) => setOpen({ comparison: all.find(({ id }) => id === comparison.id)!, ...start }) };
        // Newer work can have other pictures, so it begins anew.
        const key = `${review.run} ${comparison.id}`;
        switch (comparison.kind) {
          case 'page':
            return <Page key={key} {...common} comparison={comparison} />;
          case 'steps':
            return <Steps key={key} {...common} comparison={comparison} />;
          case 'versions':
            return <Versions key={key} {...common} comparison={comparison} at={at} onLook={onLook} />;
        }
      })}
      {shown.flatMap((comparison) => looksOfNow(comparison).filter(({ note, pictures }) => note && pictures.length > 0).map((look) => {
        const name = [placeOf(comparison, look), look.name].filter(Boolean).join(', ');
        return <p key={name} className={`break-words ${calm ? 'text-soft' : look.failed ? 'text-red' : 'text-amber'}`}>{name}: {look.note}</p>;
      }))}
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
    </>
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

function NoProof({ review, judged: { decision }, calm, sending: { busy, run } }: Pick<ProofProps, 'review' | 'judged' | 'sending'> & { calm: boolean }) {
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

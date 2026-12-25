import { type ReactNode, useRef, useState } from 'react';
import { ActButton } from '@/components/ActButton.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { messageOf, type Review, send, type TaskLine, useKept } from '../api.ts';
import { draftsOf, dropDraft } from './Comments.tsx';
import { count, lacksProof } from '../words.ts';

type Props = { review: Review; seen: string[]; drafts: boolean; next: TaskLine | null; terminalClosed: boolean; reload: () => Promise<void> };
type Row = { id: string; name: string; high: boolean; names: string[]; parts: string[]; approved: boolean };

/** The rows you say yes to. Everything that is not high risk goes together. */
function rowsOf({ parts }: Review): Row[] {
  if (!parts.length) return [{ id: 'all', name: 'The whole task', high: false, names: [], parts: [], approved: false }];
  const low = parts.filter(({ risk }) => risk !== 'high');
  const together: Row = {
    id: 'low',
    name: low.length === 1 ? low[0]!.name : `${low.length} lower-risk parts`,
    high: false,
    names: low.length > 1 ? low.map(({ name }) => name) : [],
    parts: low.map(({ id }) => id),
    approved: low.every(({ approved }) => approved),
  };
  return [
    ...(low.length ? [together] : []),
    ...parts.filter(({ risk }) => risk === 'high').map(({ id, name, approved }) => ({ id, name, high: true, names: [], parts: [id], approved })),
  ];
}

/** The page may stay open while the work goes on, and then "Approved" alone is no longer true. */
function sinceThen({ steps, state, canRetry, mergedByLgtm }: Review, { text, yes }: { text: string; yes: boolean }): string {
  if (!yes || canRetry) return text;
  if (state === 'done') return mergedByLgtm ? 'Approved. Everything passed, and it is merged.' : text;
  const isBack = steps.find(({ who }) => who === 'you')?.state === 'next';
  return isBack ? `It did not pass, so it is back at ${steps.find((step) => step.state === 'now')?.name}. You check it once more when it is ready.` : text;
}

/** The only place where a task gets your yes. */
export function Decide({ review, seen, drafts, next, terminalClosed, reload }: Props) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [said, setSaid] = useState<{ text: string; yes: boolean } | null>(null);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useKept(`reason.${review.id}`, '');
  const names = useRef(new Map<string, HTMLElement>());
  const act = async (path: string, body?: unknown): Promise<boolean> => {
    setBusy(true);
    let went = true;
    try {
      await send('POST', `/api/tasks/${review.id}/${path}`, body);
      setProblem('');
    } catch (error) {
      setProblem(messageOf(error));
      went = false;
    }
    await reload();
    setBusy(false);
    return went;
  };

  if (review.canRetry) {
    const { advice, loop, retryStep, changeStep } = review;
    const at = loop.findIndex(({ id }) => id === (reason.trim() ? changeStep : retryStep));
    const again = review.steps[at]?.state === 'past' ? loop[at] : undefined;
    const tryAgain = async (advised: string) => {
      if (await act('retry', { why: [advised, reason.trim()].filter(Boolean).join('\n') })) setReason('');
    };
    return (
      <Bar problem={problem}>
        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-0 flex-1 basis-60 text-soft">
            <p>{again ? `Try again goes back to ${again.name}.` : 'Try again starts this step over.'}</p>
            {terminalClosed && <p>The terminal of this task is closed. Open Claude in the project and tell it to run <code className="font-mono text-text">lgtm retry {review.id}</code></p>}
          </div>
          <label className="w-full space-y-1 sm:max-w-md">
            <span className="block text-soft">What should be different this time? You can leave this empty.</span>
            <Textarea value={reason} onChange={(event) => setReason(event.target.value)} className="min-h-11 text-[16px]" />
          </label>
          <div className="flex flex-wrap gap-2">
            {advice?.kind === 'given' && <ActButton busy={busy} onClick={() => tryAgain(`Follow the adviser. ${advice.text}`)}>Try again with this advice</ActButton>}
            <ActButton busy={busy} variant={advice?.kind === 'given' ? 'outline' : 'default'} onClick={() => tryAgain('')}>{advice?.kind === 'given' ? 'Try again without it' : 'Try again'}</ActButton>
          </div>
        </div>
      </Bar>
    );
  }

  if (!review.yourTurn) {
    if (!said) return null;
    return (
      <Bar problem={problem}>
        <div className="flex flex-wrap items-center gap-4">
          <p role="status" className="min-w-0 flex-1 basis-60">{sinceThen(review, said)}</p>
          {next
            ? <Button asChild variant="outline" className="h-auto min-h-9 max-w-full whitespace-normal"><a href={`#/task/${next.id}`}><span className="line-clamp-2">Next: {next.title}</span></a></Button>
            : <p className="text-soft">Nothing else needs you. <a href="#/" className="rounded-md text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">All work</a></p>}
        </div>
      </Bar>
    );
  }

  const waiting = review.comments.filter((comment) => !comment.sent).length;
  const draft = drafts && <p className="text-amber">You have a comment that is not saved.</p>;
  if (waiting) {
    const ask = async () => {
      for (const { decision, text } of draftsOf(review)) {
        if (!(await act('comments', { decision, text }))) return;
        dropDraft(review, decision);
      }
      if (await act('changes')) setSaid({ text: 'Sent. Your terminal makes the changes.', yes: false });
    };
    return (
      <Bar problem={problem}>
        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-0 flex-1 basis-60">
            <p>{count(waiting, 'comment')} not sent yet. Send {waiting === 1 ? 'it, or remove it' : 'them, or remove them'} to approve.</p>
            {drafts && <p className="text-soft">What you typed but did not save goes along.</p>}
          </div>
          <ActButton busy={busy} onClick={ask}>Ask for {waiting === 1 ? 'this change' : 'these changes'}</ActButton>
        </div>
      </Bar>
    );
  }

  const unseen = review.decisions.filter(({ decision }) => !seen.includes(decision.id)).length;
  if (unseen && !open) {
    return (
      <Bar problem={problem}>
        <div className="flex flex-wrap items-center gap-4">
          <div className="min-w-0 flex-1 basis-60">
            <p>Looked at {review.decisions.length - unseen} of {count(review.decisions.length, 'decision')}</p>
            {draft}
          </div>
          <Button variant="outline" onClick={() => setOpen(true)}>Show approvals</Button>
        </div>
      </Bar>
    );
  }

  const rows = rowsOf(review);
  const first = rows.find(({ approved }) => !approved);
  const after = review.steps[review.steps.findIndex((step) => step.state === 'now') + 1]?.name;
  const unproven = review.decisions.filter(lacksProof).length;
  const { mergedByLgtm, leftOut } = review;
  const merges = (row: Row) => mergedByLgtm && rows.every((one) => one.approved || one === row);
  const approve = async (row: Row) => {
    const last = rows.every((one) => one.approved || one === row);
    if (!(await act('approve', { parts: row.parts, version: review.version, commit: review.commit }))) return;
    if (last) setSaid({ text: after ? `Approved. ${after} is next.${mergedByLgtm ? ' lgtm merges it when everything passes.' : ''}` : 'Approved. Ready for you to merge.', yes: true });
    // Never to the next button: a second press must not say yes to something else.
    else names.current.get(row.id)?.focus();
  };
  return (
    <Bar problem={problem}>
      <p className={unseen ? 'text-soft' : ''}>{unseen ? `Looked at ${review.decisions.length - unseen} of ${count(review.decisions.length, 'decision')}` : 'You looked at everything.'}</p>
      {unproven > 0 && <p className="text-amber">No proof for {count(unproven, 'decision')}. Your yes is saved as "approved without evidence".</p>}
      {leftOut.length > 0 && (
        <details className="text-amber">
          <summary>{count(leftOut.length, 'file')} not in a commit, so lgtm would not merge {leftOut.length === 1 ? 'it' : 'them'}. Ask for a commit first, unless that is right.</summary>
          <ul className="max-h-24 list-disc overflow-y-auto pl-5 text-[13px]">{leftOut.map((file) => <li key={file} className="break-all">{file}</li>)}</ul>
        </details>
      )}
      {draft}
      <ul className="max-h-[40dvh] divide-y divide-faint overflow-y-auto">
        {rows.map((row) => (
          <li key={row.id} className="flex items-center gap-4 py-2">
            <div className="min-w-0 flex-1">
              <p
                tabIndex={-1}
                ref={(element) => void (element ? names.current.set(row.id, element) : names.current.delete(row.id))}
                className="line-clamp-2 break-words outline-none"
              >
                {row.high && <span className="mr-2 font-medium text-amber">High risk</span>}
                {row.name}
              </p>
              {row.names.length > 0 && (
                <details className="text-[13px] text-soft">
                  <summary>Show names</summary>
                  <ul className="list-disc pl-5">{row.names.map((name) => <li key={name} className="break-words">{name}</li>)}</ul>
                </details>
              )}
            </div>
            {row.approved
              ? <span className="min-w-28 text-center text-soft">Approved</span>
              : <ActButton busy={busy} variant={row === first && !unseen ? 'default' : 'outline'} aria-label={`${merges(row) ? 'Approve and merge' : 'Looks right'}: ${row.name}`} onClick={() => approve(row)} className="h-10 min-w-28">{merges(row) ? 'Approve and merge' : 'Looks right'}</ActButton>}
          </li>
        ))}
      </ul>
      {mergedByLgtm
        ? <p className="text-[13px] text-soft">After the last yes{after === 'Test together' ? '' : ` and ${after}`}, lgtm tests this with the newest main branch and merges it on this computer. It never pushes.</p>
        : after && <p className="text-[13px] text-soft">After the last yes: {after} starts.</p>}
    </Bar>
  );
}

function Bar({ problem, children }: { problem: string; children: ReactNode }) {
  return (
    <section aria-label="Your decision" className="sticky bottom-0 border-t border-line bg-header py-3">
      <div className="mx-auto max-w-6xl space-y-1 px-4 sm:px-6">
        {children}
        {problem && <p role="alert" className="text-red">{problem}</p>}
      </div>
    </section>
  );
}

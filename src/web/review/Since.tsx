import { ChevronRight } from 'lucide-react';
import { sumOf } from '../../core/times.ts';
import type { Review } from '../api.ts';
import { count, lasted, splitDecision, timeOf } from '../words.ts';

type AgainProps = { review: Review; since: NonNullable<Review['since']> };

/** On a second look, one line that says what it was about. What you asked is in the sheet. */
export function AgainRow({ review: { decisions }, since: { approved, asked }, onOpen }: AgainProps & { onOpen: () => void }) {
  const fresh = decisions.filter(({ same }) => !same).length;
  const says = approved ? 'New code since your yes' : `You asked for ${count(asked.length, 'change')}`;
  return (
    <button type="button" onClick={onOpen} className="-mx-2 flex h-11 w-[calc(100%+1rem)] cursor-pointer items-center gap-2 rounded-md px-2 text-left text-label text-soft hover:bg-panel hover:text-text focus-visible:outline-2 focus-visible:outline-ring">
      <span className="min-w-0 flex-1 truncate">{says}</span>
      <span className="shrink-0">{fresh ? `${fresh} of ${decisions.length} to look at` : 'All as you saw it'}</span>
      <ChevronRight aria-hidden className="size-4 shrink-0" />
    </button>
  );
}

export function Again({ review: { decisions }, since: { at, approved, asked, files } }: AgainProps) {
  const about = (id: string | null) => decisions.find(({ decision }) => decision.id === id)?.decision.text;
  return (
    <div className="space-y-4">
      <p className="text-small text-soft">{approved ? 'You said yes' : 'You asked'} on {timeOf(at)}. {files.length ? `${count(files.length, 'file')} changed since then.` : 'No file changed since then.'}</p>
      {asked.length > 0 && (
        <ul className="space-y-2">
          {asked.map(({ decision, text }, i) => (
            <li key={i} className="rounded-lg bg-raised px-4 py-3">
              <p className="break-words whitespace-pre-wrap">{text}</p>
              <p className="line-clamp-2 text-small break-words text-soft">{splitDecision(about(decision) ?? 'The whole task').title}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Tests can be removed for a good reason, so this tells and does not block. */
export function LostTests({ tests: { gone, skipped } }: { tests: NonNullable<Review['tests']> }) {
  const says = [gone.length && `${count(gone.length, 'test')} from before this task ${gone.length === 1 ? 'is' : 'are'} gone or renamed`, skipped.length && `${count(skipped.length, 'test')} ${skipped.length === 1 ? 'is' : 'are'} skipped now`].filter(Boolean);
  if (!says.length) return null;
  return (
    <details className="text-amber">
      <summary className="py-3">{says.join(', and ')}</summary>
      <ul className="max-h-60 list-disc space-y-1 overflow-y-auto pt-1 pl-5 text-text">
        {gone.map((name) => <li key={name} className="break-words">{name}</li>)}
        {skipped.map((name) => <li key={name} className="break-words">{name} <span className="text-soft">skipped</span></li>)}
      </ul>
    </details>
  );
}

export function TimesLine({ times, open }: { times: Review['times']; open: boolean }) {
  const { all, looks } = times;
  const [you, checks] = [sumOf(times, 'you'), sumOf(times, 'checks')];
  const parts = [
    `${open ? 'Started' : 'Took'} ${lasted(all)}${open ? ' ago' : ''}`,
    you > 0 && `waited ${lasted(you)} for you`,
    looks > 0 && `came to you ${looks === 1 ? 'once' : `${looks} times`}`,
    checks > 0 && `checks took ${lasted(checks)}`,
  ];
  return <p className="text-small text-soft">{parts.filter(Boolean).join(', ')}.</p>;
}

import type { Review } from '../api.ts';
import { count, lasted, timeOf } from '../words.ts';
import { Changes } from './Changes.tsx';

/** For a second look: only what is new since the first one. */
export function Since({ since }: { since: NonNullable<Review['since']> }) {
  const when = `${since.approved ? 'your yes' : 'you asked for changes'}, ${timeOf(since.at)}`;
  if (!since.files.length) return <p className="text-soft">No file changed since {when}.</p>;
  return (
    <details open>
      <summary className="py-1 font-medium">New since {when}: {count(since.files.length, 'file')}</summary>
      <div className="pt-2"><Changes files={since.files} /></div>
    </details>
  );
}

/** Tests can be removed for a good reason, so this tells and does not block. */
export function LostTests({ tests: { gone, skipped } }: { tests: NonNullable<Review['tests']> }) {
  const says = [gone.length && `${count(gone.length, 'test')} from before this task ${gone.length === 1 ? 'is' : 'are'} gone or renamed`, skipped.length && `${count(skipped.length, 'test')} ${skipped.length === 1 ? 'is' : 'are'} skipped now`].filter(Boolean);
  if (!says.length) return null;
  return (
    <details className="text-amber">
      <summary className="py-1">{says.join(', and ')}</summary>
      <ul className="max-h-60 list-disc space-y-1 overflow-y-auto pt-1 pl-5 text-text">
        {gone.map((name) => <li key={name} className="break-words">{name}</li>)}
        {skipped.map((name) => <li key={name} className="break-words">{name} <span className="text-soft">skipped</span></li>)}
      </ul>
    </details>
  );
}

export function TimesLine({ times: { all, you, lgtm, looks }, open }: { times: Review['times']; open: boolean }) {
  const parts = [
    `${open ? 'Started' : 'Took'} ${lasted(all)}${open ? ' ago' : ''}`,
    you > 0 && `waited ${lasted(you)} for you`,
    looks > 0 && `came to you ${looks === 1 ? 'once' : `${looks} times`}`,
    lgtm > 0 && `checks took ${lasted(lgtm)}`,
  ];
  return <p className="text-[13px] leading-[18px] text-soft">{parts.filter(Boolean).join(', ')}.</p>;
}

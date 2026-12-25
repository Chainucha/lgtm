import { Monitor } from 'lucide-react';
import { useState } from 'react';
import { Choice } from '@/components/Choice.tsx';
import { isHere, type Review } from '../api.ts';
import { count, timeOf } from '../words.ts';
import { Changes } from './Changes.tsx';

export const linesIn = (files: Review['files']) => files.reduce((sum, { added, removed }) => sum + added + removed, 0);
/** From here on a review is harder than it has to be. */
const MANY_LINES = 400;

/** The code of the task. On a second look it starts with what is new. */
export function Code({ review }: { review: Review }) {
  const { files, site, overlaps, since } = review;
  const [shows, setShows] = useState<'new' | 'all'>('new');
  const isNew = !!since?.files.length && shows === 'new';
  const lines = linesIn(files);
  return (
    <div className="space-y-3">
      {lines >= MANY_LINES && <p className="text-soft">{lines} lines in {count(files.length, 'file')}. A smaller task is easier to check.</p>}
      {overlaps.map(({ task, files: same }) => <p key={task} className="break-words text-soft">Task {task} changes the same lines in {same.join(', ')}.</p>)}
      {site && <Site review={review} site={site} />}
      {since && since.files.length > 0 && (
        <Choice label="Which changes" className="max-sm:w-full sm:w-fit" value={shows} onChange={setShows} options={[{ value: 'new', text: `New, ${count(since.files.length, 'file')}` }, { value: 'all', text: `All, ${count(files.length, 'file')}` }]} />
      )}
      {since && (isNew || !since.files.length) && <p className="text-small text-soft">{isNew ? 'New' : 'No file changed'} since {since.approved ? 'your yes' : 'you asked'}, {timeOf(since.at)}.</p>}
      <Changes key={isNew ? 'new' : 'all'} files={isNew ? since.files : files} />
    </div>
  );
}

function Site({ review, site }: { review: Review; site: NonNullable<Review['site']> }) {
  if (!isHere()) return <p className="flex items-center gap-2 text-soft"><Monitor aria-hidden className="size-4 shrink-0" />The live site opens only on your computer.</p>;
  if (!site.running) return <p className="break-words text-soft">This task’s site is not running. Start it in {review.folder} with <code className="font-mono text-text">{site.start}</code></p>;
  return <p><a href={site.address} target="_blank" rel="noreferrer" className="rounded-md break-all text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring">Open this task’s site, {site.address}</a></p>;
}

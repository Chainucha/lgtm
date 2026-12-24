import type { Judged } from '../../core/proof.ts';
import type { Review } from '../api.ts';

const NOTHING = 'Nobody pointed at a test or a page for this. Only the worker says it is done. Try it yourself, or ask for proof in a comment.';

/** What lgtm saw for one decision. */
export function Proof({ judged, review }: { judged: Judged; review: Review }) {
  if (!judged.shows.length) return <p className="text-soft">{NOTHING}</p>;
  return (
    <ul className="space-y-4">
      {judged.shows.map((show) => (
        <li key={`${show.kind} ${show.what}`} className="space-y-2">
          <p>
            {show.kind === 'test' ? 'Test ' : 'Page '}
            <span className="font-medium break-words">{show.what}</span>
            {show.kind === 'test' && show.result === 'passed' && ' passed when lgtm ran it'}
          </p>
          {show.note && <p className={`break-words whitespace-pre-wrap ${show.result === 'failed' ? 'text-red' : 'text-amber'}`}>{show.note}</p>}
          {show.pictures.length > 0 && (
            <div className="flex flex-wrap items-start gap-3">
              {show.pictures.map((file) => {
                const size = file.includes('phone') ? 'phone' : 'desktop';
                return (
                  <a key={file} href={`/proof/${review.id}/${review.run}/${file}`} target="_blank" rel="noreferrer" className="block rounded-md border border-line focus-visible:outline-2 focus-visible:outline-ring">
                    <img src={`/proof/${review.id}/${review.run}/${file}`} alt={`${show.what} at ${size} width`} className="max-h-96 rounded-md object-top" />
                  </a>
                );
              })}
            </div>
          )}
          {show.kind === 'page' && review.site && (
            <a href={new URL(show.what, review.site.address).href} target="_blank" rel="noreferrer" className="inline-block text-primary underline underline-offset-4">
              Open this page
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}

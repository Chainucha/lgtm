import type { Review } from '../api.ts';
import { ALERT_TEXT } from '../words.ts';
import { againWords, briefLines, shortLines } from './short.ts';

/** The task in four lines, or in the two that the decisions beside it don't say. The full words stand elsewhere, so a long line is cut here. */
export function InShort({ review, brief = false }: { review: Review; brief?: boolean }) {
  const lines = (brief ? briefLines : shortLines)(review.inShort);
  const again = againWords(review.inShort, lines);
  if (!lines.length) return null;
  return (
    <section aria-label="In short" className="space-y-2 text-label">
      {again && <p>{again}</p>}
      <dl className="space-y-1">
        {lines.map(({ label, from, text, waits }) => (
          <div key={label} className={`grid gap-2 ${brief ? 'grid-cols-[4.5rem_minmax(0,1fr)]' : 'grid-cols-[8.25rem_minmax(0,1fr)]'}`}>
            <dt className="font-bold">{label}</dt>
            <dd title={text} className={`${brief ? 'line-clamp-2' : 'line-clamp-4'} break-words ${waits ? ALERT_TEXT[review.alert] : ''}`}>{from && <span className="text-soft">{from} </span>}{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

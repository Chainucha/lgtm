import type { Review } from '../api.ts';
import { ALERT_TEXT } from '../words.ts';
import { againWords, shortLines } from './short.ts';

/** The task in four lines. The full words stand elsewhere, so a long line is cut here. */
export function InShort({ review }: { review: Review }) {
  const again = againWords(review.inShort);
  return (
    <section aria-label="In short" className="space-y-2 text-label">
      {again && <p>{again}</p>}
      <dl className="space-y-1">
        {shortLines(review.inShort).map(({ label, from, text, waits }) => (
          <div key={label} className="grid grid-cols-[8.25rem_minmax(0,1fr)] gap-2">
            <dt className="font-bold">{label}</dt>
            <dd title={text} className={`line-clamp-4 break-words ${waits ? ALERT_TEXT[review.alert] : ''}`}>{from && <span className="text-soft">{from} </span>}{text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

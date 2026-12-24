import type { Ref } from 'react';
import { splitDecision } from '../words.ts';

const LONG = 90;

/** A decision as a heading. A long one is set as normal text, because long bold text is hard to read. */
export function Heading({ text, number, ref }: { text: string; number?: number; ref?: Ref<HTMLHeadingElement> }) {
  const { title, details } = splitDecision(text);
  const look = title.length > LONG ? 'max-w-[65ch] text-base leading-relaxed font-normal' : 'text-xl leading-snug font-medium';
  return (
    <>
      <h2 ref={ref} tabIndex={-1} className={`scroll-mt-6 break-words outline-none ${look}`}>{number !== undefined && `${number}. `}{title}</h2>
      {details && <p className="max-w-[65ch] break-words whitespace-pre-line text-soft">{details}</p>}
    </>
  );
}

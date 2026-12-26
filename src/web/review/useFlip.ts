import { useState } from 'react';
import type { Look } from './look.ts';

/** Which look shows, and the older one you saw last. The marks on "Now" are what is different from that one. */
export function useFlip(looks: Look[], { at = looks.length - 1, against = looks[0]!.key }: { at?: number; against?: string } = {}) {
  const [flip, setFlip] = useState({ at, against });
  const go = (to: number) => setFlip((last) => ({ at: to, against: to < looks.length - 1 ? looks[to]!.key : last.against }));
  return { ...flip, go };
}

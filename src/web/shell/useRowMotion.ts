import { type RefObject, useLayoutEffect, useRef } from 'react';

/** Rows slide from where they were to where they are now, so you see what moved. Each row has its name in `data-row`. */
export function useRowMotion(list: RefObject<HTMLOListElement | null>, ids: string[]) {
  const before = useRef(new Map<string, number>());
  useLayoutEffect(() => {
    const rows = [...(list.current?.children ?? [])] as HTMLElement[];
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const row of rows) {
      const was = before.current.get(row.dataset.row!);
      if (calm || !before.current.size) continue;
      if (was === undefined) row.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 150, easing: 'ease-out' });
      else if (was !== row.offsetTop) row.animate([{ transform: `translateY(${was - row.offsetTop}px)` }, { transform: 'none' }], { duration: 200, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' });
    }
    before.current = new Map(rows.map((row) => [row.dataset.row!, row.offsetTop]));
  }, [ids.join()]);
}

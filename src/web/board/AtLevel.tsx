import { useViewportStore } from '@xyflow/react';
import type { ReactNode } from 'react';
import { type Level, levelAt, ZOOM } from './cards.ts';

export const useLevel = (): Level => useViewportStore((state) => levelAt(state.transform[2]));

/** Draws its content in screen pixels, so text has a normal size at Far, Middle and Close. The place on the board stays the same. */
export function AtLevel({ width, height, children }: { width: number; height: number; children: ReactNode }) {
  const level = useLevel();
  const zoom = ZOOM[level];
  return (
    <div key={level} className="level-in" style={{ width: width * zoom, height: height * zoom, transform: `scale(${1 / zoom})`, transformOrigin: '0 0' }}>
      {children}
    </div>
  );
}

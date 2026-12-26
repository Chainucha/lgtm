import type { CSSProperties } from 'react';
import type { Drawn } from '../graph/layout.ts';
import type { Arrow } from './graph.ts';

const HEAD = 9;
const SPEED = 70;
const SPARKS = 2;

/** All arrows in one picture, the lit ones on top. The order of the parts is in words on the cards too. */
export function Arrows({ lines, width, height }: { lines: Drawn<Arrow>[]; width: number; height: number }) {
  return (
    <svg aria-hidden width={width} height={height} className="absolute inset-0 overflow-visible">
      {[...lines].sort((a, b) => Number(a.lit) - Number(b.lit)).map(({ from, to, lit, points, path }) => {
        const [before, end] = [points.at(-2)!, points.at(-1)!];
        const turn = before.x === end.x ? 90 : 0;
        const long = points.slice(1).reduce((sum, { x, y }, i) => sum + Math.abs(x - points[i]!.x) + Math.abs(y - points[i]!.y), 0);
        return (
          <g key={`${from}-${to}`} className={`p-arrow ${lit ? 'is-lit' : ''}`}>
            <path d={path} />
            <path d={`M${-HEAD} -5L0 0L${-HEAD} 5z`} transform={`translate(${end.x} ${end.y}) rotate(${turn})`} className="p-head" />
            {lit && Array.from({ length: SPARKS }, (_, i) => {
              const took = Math.max(1.5, long / SPEED);
              const run = { offsetPath: `path("${path}")`, '--at': `${(100 * (i + 1)) / (SPARKS + 1)}%`, '--took': `${took}s`, '--wait': `${(-took * i) / SPARKS}s` } as CSSProperties;
              return <circle key={i} r="4" className="p-spark" style={run} />;
            })}
          </g>
        );
      })}
    </svg>
  );
}

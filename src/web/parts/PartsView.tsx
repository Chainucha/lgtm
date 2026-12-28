import './parts.css';
import { ArrowLeft } from 'lucide-react';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Review, SessionLine } from '../api.ts';
import { InShort } from '../review/InShort.tsx';
import { useWidth } from '../shell/useWidth.ts';
import { Arrows } from './Arrows.tsx';
import { PartView } from './cards.tsx';
import { type PartGraph, partGraphOf } from './graph.ts';
import { placeParts, roomFor } from './places.ts';
import { Legend, Whole } from './Whole.tsx';

const TICK_MS = 30_000;

type Props = { review: Review; sessions: SessionLine[] | null; inSheet?: boolean };

/** One task as its parts with arrows, and who works on them. It only shows, and has nothing to press that changes the work. */
export function PartsView({ review, sessions, inSheet = false }: Props) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  const graph = useMemo(() => partGraphOf(review, sessions, now), [review, sessions, now]);
  const { id, title, project, steps, open, loop } = review;
  const step = steps.findIndex(({ state }) => state === 'now');
  const isPlanned = step > 0 || !open || loop[0]?.id !== 'plan';
  const Title = inSheet ? 'h3' : 'h1';
  return (
    <div className="parts">
      <section aria-label="The task" className="p-intro">
        <div>
          <div className="flex items-start">
            {!inSheet && <a href={`#/task/${id}`} aria-label={`Back to task ${id}`} className="p-back"><ArrowLeft aria-hidden className="size-5" /></a>}
            <div className="min-w-0">
              <Title className="p-title">{title}</Title>
              <p className="text-soft">Parts of task {id}, {project}, {open ? `step ${steps[step]?.name ?? ''}` : 'ended'}</p>
            </div>
          </div>
          <InShort review={review} brief={!inSheet} />
        </div>
      </section>
      {/* Nothing in here has to be pressed, so the drawing itself takes the keys that scroll. */}
      <section aria-label="Parts, and which one needs which" tabIndex={0} className="p-canvas">
        {!graph.parts.length && <p className="mx-auto mb-6 max-w-160">{isPlanned ? 'This task has no parts.' : 'This task has no parts yet. The plan makes them.'}</p>}
        <Drawing graph={graph} />
      </section>
    </div>
  );
}

/** Cards are as high as their words. So they are drawn once, measured, and put in their places before you see them. */
function useHeights() {
  const ref = useRef<HTMLDivElement>(null);
  const [heights, setHeights] = useState<ReadonlyMap<string, number>>(new Map());
  useLayoutEffect(() => {
    const boxes = [...ref.current!.querySelectorAll<HTMLElement>('[data-box]')];
    const read = () => {
      const next = new Map(boxes.map((box) => [box.dataset.box!, box.offsetHeight]));
      setHeights((last) => (next.size === last.size && [...next].every(([key, high]) => last.get(key) === high) ? last : next));
    };
    read();
    const watch = new ResizeObserver(read);
    boxes.forEach((box) => watch.observe(box));
    return () => watch.disconnect();
  });
  return { ref, heights };
}

function Drawing({ graph }: { graph: PartGraph }) {
  const { ref, width } = useWidth<HTMLDivElement>();
  return <div ref={ref}>{width > 0 && <Placed graph={graph} width={width} />}</div>;
}

function Placed({ graph, width }: { graph: PartGraph; width: number }) {
  const { parts, arrows, whole } = graph;
  const { ref, heights } = useHeights();
  const room = roomFor(parts.map(({ number }) => number), arrows, width);
  const places = parts.length ? placeParts(room, arrows, heights) : null;
  const spot = (at: { x: number; y: number; width: number } | null | undefined) => (at ? { position: 'absolute' as const, left: at.x, top: at.y, width: at.width } : {});
  const hasWhole = whole.needs !== null || whole.workers.length > 0 || whole.note !== '';
  return (
    <div ref={ref} className="relative mx-auto" style={{ maxWidth: parts.length ? Math.max(room.width, places?.key ? places.key.x + places.key.width : 0) : 640 }}>
      {places && (
        <div style={{ height: places.bottom }}>
          <Arrows lines={places.lines} width={room.width} height={places.bottom} />
          <ol>
            {parts.map((part) => (
              <li key={part.id} data-box={part.number} className={`p-group is-${part.state}`} style={spot({ ...places.cards.get(part.number)!, width: room.widths.get(part.number)! })}>
                <PartView part={part} />
              </li>
            ))}
          </ol>
        </div>
      )}
      {hasWhole && <section aria-labelledby="parts-whole" data-box="whole" className={`p-whole ${places && !places.whole ? 'mt-7' : ''}`} style={spot(places?.whole)}><Whole whole={whole} /></section>}
      {places && <section aria-labelledby="parts-key" data-box="key" className={`p-key ${places.key ? '' : 'mt-7'}`} style={spot(places.key)}><Legend graph={graph} /></section>}
    </div>
  );
}

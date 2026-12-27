import { useLayoutEffect, useRef, useState } from 'react';
import { type Review, send } from '../api.ts';
import { thingsToKnow, troubleIn } from './know.ts';
import { type Act, actOf, decisionsIn, isPassed, nextStop, type Stop, stopsOf, yesesOf } from './stops.ts';

/** A second tap of a double tap comes sooner than this. */
export const STILL_MS = 800;

export type Walk = {
  stops: Stop[];
  /** Undefined only for a task without decisions that is not yours to check now. */
  stop: Stop | undefined;
  next: Stop | null;
  act: Act | null;
  seen: ReadonlySet<string>;
  passed: (stop: Stop) => boolean;
  go: (to: Stop) => void;
  /** What the button does where it only goes on. It does nothing at a yes. */
  goOn: () => void;
  goBack: () => void;
  /** Remembers that you looked at what this stop shows. */
  look: () => void;
  /** Runs the work, unless the stop, its proof or its button changed a moment ago. So no press counts for something you did not see. */
  press: (work: () => void) => void;
  heading: React.RefObject<HTMLHeadingElement | null>;
};

/** Where you are in a review, and what you have passed. */
export function useWalk(review: Review, hasChanges: boolean): Walk {
  // The page may stay open while the work goes on and comes back. Then you start again.
  const turn = `${review.yourTurn} ${review.since?.at}`;
  const [startedAt, setStartedAt] = useState(turn);
  // lgtm keeps what you looked at. This is only what it has not told back yet.
  const [justSeen, setJustSeen] = useState<string[]>([]);
  const seen = new Set(review.decisions.flatMap(({ decision, look, looked }) => (looked || justSeen.includes(look) ? [decision.id] : [])));
  const parts = yesesOf(review);
  const stops = stopsOf({ ...review, parts });
  const passed = (stop: Stop) => isPassed(stop, seen, parts);
  const first = stops.find((stop) => !passed(stop)) ?? stops[0];
  const [key, setKey] = useState<string>();
  if (startedAt !== turn) {
    setStartedAt(turn);
    setJustSeen([]);
    setKey(undefined);
  } else if (key === undefined && first) setKey(first.key);
  const stop = stops.find((one) => one.key === key) ?? first;
  const movedAt = useRef(-STILL_MS);
  const heading = useRef<HTMLHeadingElement>(null);

  const act = stop ? actOf(stops, stop, { parts, passed, hasChanges }) : null;

  const shown = useRef(stop?.key);
  const sees = [stop?.key, act?.does, troubleIn(thingsToKnow(review))?.key, review.version, review.commit, ...review.decisions.map(({ look }) => look)].join();
  useLayoutEffect(() => {
    movedAt.current = performance.now();
    if (shown.current === stop?.key) return;
    shown.current = stop?.key;
    window.scrollTo(0, 0);
    heading.current?.closest('[data-scroll]')?.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, [sees]);

  const look = () => {
    for (const { decision, look: what } of review.decisions) {
      if (!stop || !decisionsIn(stop).includes(decision.id) || seen.has(decision.id)) continue;
      setJustSeen((before) => [...before, what]);
      // When this fails, the look still counts on this page, and you only look once more on another device.
      send('POST', `/api/tasks/${review.id}/looks`, { decision: decision.id, look: what }).catch(() => {});
    }
  };
  const go = (to: Stop) => {
    movedAt.current = performance.now();
    setKey(to.key);
  };
  const press = (work: () => void) => {
    if (performance.now() - movedAt.current >= STILL_MS) work();
  };
  return {
    stops, stop, act, seen, passed, look, heading, go, press,
    next: stop ? nextStop(stops, stop, passed) : null,
    goOn: () => act?.does === 'next' && press(() => {
      look();
      go(act.to);
    }),
    goBack: () => {
      const before = stops[stops.findIndex((one) => one === stop) - 1];
      if (before) go(before);
    },
  };
}

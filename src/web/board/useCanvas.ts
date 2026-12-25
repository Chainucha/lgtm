import { type Node, useReactFlow } from '@xyflow/react';
import { useLayoutEffect, useRef, useState } from 'react';

export const FLY_MS = 320;
export const EDGE = 20;
export const MIN_ZOOM = 0.4;
export const MAX_ZOOM = 2;
export const glide = () => ({ duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : FLY_MS });

/** Moving around on a canvas, the same on the Board and the Graph. */
export function useCanvas<N extends Node>() {
  const flow = useReactFlow<N>();
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 1080, height: 756 });
  useLayoutEffect(() => {
    const measure = () => {
      const { clientWidth, clientHeight } = box.current!;
      setRoom({ width: clientWidth - EDGE * 2, height: clientHeight - EDGE * 2 });
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(box.current!);
    return () => watch.disconnect();
  }, []);

  const element = (id: string) => box.current?.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`) ?? null;
  const goTo = (id: string, zoom = flow.getZoom()) => {
    const node = flow.getNode(id);
    if (node) void flow.setCenter(node.position.x + node.width! / 2, node.position.y + node.height! / 2, { zoom, ...glide() });
  };
  const focusOn = (id: string) => element(id)?.querySelector<HTMLElement>('[data-title]')?.focus({ preventScroll: true });
  /** Moves the view only when the card is outside it. */
  const reveal = (id: string) => {
    const at = element(id);
    if (!at) return;
    const [card, view] = [at.getBoundingClientRect(), box.current!.getBoundingClientRect()];
    if (card.left < view.left || card.right > view.right || card.top < view.top || card.bottom > view.bottom) goTo(id);
  };
  return {
    flow, box, room, element, goTo, focusOn,
    reveal,
    focus(id: string) {
      focusOn(id);
      reveal(id);
    },
    /** A canvas that is too big even at the smallest size starts at its top left. */
    showAll() {
      const { x, y, width, height } = flow.getNodesBounds(flow.getNodes());
      const zoom = Math.max(MIN_ZOOM, Math.min(1, room.width / width, room.height / height));
      void flow.setViewport({ x: EDGE + Math.max(0, (room.width - width * zoom) / 2) - x * zoom, y: EDGE - y * zoom, zoom }, glide());
    },
  };
}

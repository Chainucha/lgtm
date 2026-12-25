import { useLayoutEffect, useRef, useState } from 'react';

/** The width of an element in px, and 0 until it is on the page. While it is hidden the last width stays, so what is drawn with it keeps its state. */
export function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const read = () => element.clientWidth && setWidth(element.clientWidth);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  return { ref, width };
}

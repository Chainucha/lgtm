import { ChevronDown } from 'lucide-react';
import { useLayoutEffect, useState } from 'react';
import { useWidth } from '../shell/useWidth.ts';

/** Somebody's exact words. `cut` says after how many lines they stop, and then a tap shows the rest. */
export function Words({ text, cut, className = '' }: { text: string; cut: 'line-clamp-2' | 'line-clamp-3'; className?: string }) {
  const { ref, width } = useWidth<HTMLSpanElement>();
  const [long, setLong] = useState(false);
  const [all, setAll] = useState(false);
  // In a closed row it has no width, so it is measured again when the row opens.
  useLayoutEffect(() => setLong(ref.current!.scrollHeight > ref.current!.clientHeight + 2), [text, width]);
  const words = <span ref={ref} className={`min-w-0 flex-1 break-words whitespace-pre-wrap ${all ? '' : cut}`}>{text}</span>;
  const look = `flex w-full items-end gap-2 text-left ${className}`;
  if (!long || all) return <p className={look}>{words}</p>;
  return (
    <button type="button" aria-expanded={false} onClick={() => setAll(true)} className={`min-h-11 cursor-pointer rounded-md focus-visible:outline-2 focus-visible:outline-ring ${look}`}>
      {words}<span className="sr-only">. Show all</span><ChevronDown aria-hidden className="mb-1 size-4 shrink-0 text-soft" />
    </button>
  );
}

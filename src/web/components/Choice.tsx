import { type KeyboardEvent, type ReactNode, useRef } from 'react';

type Props<T> = { label: string; value: T; options: { value: T; text: ReactNode; name?: string }[]; onChange: (value: T) => void; className?: string };

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/** Pick one of a few. Something is always picked, and all parts are equally wide. Tab stops at the picked one, and the arrows go to the others. */
export function Choice<T extends string | number>({ label, value, options, onChange, className = '' }: Props<T>) {
  const group = useRef<HTMLDivElement>(null);
  const onKeyDown = (event: KeyboardEvent) => {
    const by = STEP[event.key];
    if (!by) return;
    event.preventDefault();
    event.stopPropagation();
    const next = (options.findIndex((option) => option.value === value) + by + options.length) % options.length;
    onChange(options[next]!.value);
    group.current?.querySelectorAll('button')[next]?.focus();
  };
  return (
    <div ref={group} role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className={`grid shrink-0 auto-cols-fr grid-flow-col rounded-md bg-panel ${className}`}>
      {options.map((option) => {
        const picked = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={picked}
            aria-label={option.name}
            tabIndex={picked ? 0 : -1}
            onClick={() => onChange(option.value)}
            // The colour stops short of the edge, and the target doesn't.
            className={`relative h-10 min-w-10 cursor-pointer px-4 text-label before:absolute before:inset-1 before:rounded-sm pointer-coarse:h-11 pointer-coarse:min-w-11 ${picked ? 'text-text before:bg-secondary' : 'text-soft hover:text-text'} focus-visible:outline-none focus-visible:before:outline-2 focus-visible:before:outline-ring`}
          >
            <span className="relative">{option.text}</span>
          </button>
        );
      })}
    </div>
  );
}

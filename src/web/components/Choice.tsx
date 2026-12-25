import type { ReactNode } from 'react';

type Props<T> = { label: string; value: T; options: { value: T; text: ReactNode; name?: string }[]; onChange: (value: T) => void; tall?: boolean; even?: boolean };

/** Pick one of a few. Something is always picked. With `even`, all parts are equally wide and the marker slides. */
export function Choice<T extends string | number>({ label, value, options, onChange, tall = false, even = false }: Props<T>) {
  const at = options.findIndex((option) => option.value === value);
  return (
    <div role="group" aria-label={label} className={`relative shrink-0 rounded-md bg-panel p-1 ${even ? 'grid auto-cols-fr grid-flow-col' : 'flex gap-1'}`}>
      {even && at >= 0 && (
        <span
          aria-hidden
          className="absolute inset-y-1 left-1 rounded-sm bg-secondary transition-transform duration-160 ease-settle motion-reduce:transition-none"
          style={{ width: `calc((100% - 0.5rem) / ${options.length})`, transform: `translateX(${at * 100}%)` }}
        />
      )}
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          aria-label={option.name}
          onClick={() => onChange(option.value)}
          className={`relative min-w-8 cursor-pointer rounded-sm px-3 max-sm:px-2 ${tall ? 'h-10' : 'h-8'} text-soft hover:text-text focus-visible:outline-2 focus-visible:outline-ring aria-pressed:text-text ${even ? '' : 'aria-pressed:bg-secondary'}`}
        >
          {option.text}
        </button>
      ))}
    </div>
  );
}

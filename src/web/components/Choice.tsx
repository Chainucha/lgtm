import type { ReactNode } from 'react';

type Props<T> = { label: string; value: T; options: { value: T; text: ReactNode; name?: string }[]; onChange: (value: T) => void; tall?: boolean };

/** Pick one of a few. Something is always picked. */
export function Choice<T extends string | number>({ label, value, options, onChange, tall = false }: Props<T>) {
  return (
    <div role="group" aria-label={label} className="flex shrink-0 gap-1 rounded-md bg-panel p-1">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          aria-label={option.name}
          onClick={() => onChange(option.value)}
          className={`min-w-8 cursor-pointer rounded-sm px-3 ${tall ? 'h-10' : 'h-8'} text-soft hover:text-text focus-visible:outline-2 focus-visible:outline-ring aria-pressed:bg-secondary aria-pressed:text-text`}
        >
          {option.text}
        </button>
      ))}
    </div>
  );
}

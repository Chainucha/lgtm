import { type ReactNode, useId } from 'react';

type RowProps = { id: string; 'aria-invalid': true | undefined; 'aria-describedby': string | undefined };
type Props = { label: string; help?: ReactNode; /** Red stops a save, amber warns. */ problem?: { text: string; tone: 'red' | 'amber' } | undefined; children: (props: RowProps) => ReactNode };

/** A field with its name above it, and below it what it means and what is wrong with it. */
export function FieldRow({ label, help, problem, children }: Props) {
  const id = useId();
  const wrong = problem?.tone === 'red';
  return (
    <div>
      <label htmlFor={id} className="font-medium">{label}</label>
      <div className="mt-1.5">{children({ id, 'aria-invalid': wrong || undefined, 'aria-describedby': help || problem ? `${id}-help` : undefined })}</div>
      <div id={`${id}-help`} className="mt-1 text-small">
        {help && <p className="text-soft">{help}</p>}
        {problem && <p className={wrong ? 'text-red' : 'text-amber'}>{problem.text}</p>}
      </div>
    </div>
  );
}

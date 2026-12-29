import { type ReactNode, useId } from 'react';
import { InfoTip } from './InfoTip.tsx';

type RowProps = { id: string; 'aria-invalid': true | undefined; 'aria-describedby': string | undefined };
type Props = { label: string; help?: ReactNode; /** What it means, behind an i beside the name. */ info?: ReactNode; /** Beside the name, at the other end. */ aside?: ReactNode; /** Red stops a save, amber warns. */ problem?: { text: string; tone: 'red' | 'amber' } | undefined; children: (props: RowProps) => ReactNode };

/** A field with its name above it, and below it what it means and what is wrong with it. */
export function FieldRow({ label, help, info, aside, problem, children }: Props) {
  const id = useId();
  const wrong = problem?.tone === 'red';
  return (
    <div>
      <div className={info || aside ? 'flex min-h-6 items-center gap-1' : ''}>
        <label htmlFor={id} className="font-medium">{label}</label>
        {info && <InfoTip about={label}>{info}</InfoTip>}
        {aside && <div className="ml-auto">{aside}</div>}
      </div>
      <div className="mt-1.5">{children({ id, 'aria-invalid': wrong || undefined, 'aria-describedby': help || info || problem ? `${id}-help` : undefined })}</div>
      <div id={`${id}-help`} className="mt-1 text-small">
        {info && <div className="sr-only">{info}</div>}
        {help && <p className="text-soft">{help}</p>}
        {problem && <p className={wrong ? 'text-red' : 'text-amber'}>{problem.text}</p>}
      </div>
    </div>
  );
}

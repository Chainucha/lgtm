import { Check, Lock, Plus, X } from 'lucide-react';
import { createContext, type KeyboardEvent, type ReactNode, useContext, useId, useRef } from 'react';
import { FieldRow } from '@/components/FieldRow.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Switch } from '@/components/ui/switch.tsx';
import { Textarea } from '@/components/ui/textarea.tsx';
import { useToast } from '../shell/Toasts.tsx';
import type { Option, Wrong } from './forms.ts';

/** What is wrong in this form, and which of its fields this device can only look at. */
export const FormContext = createContext<{ wrong: Wrong; locked: readonly string[] }>({ wrong: {}, locked: [] });
/** `at` names a field, such as `checks.0.run`. A lock counts for everything in a list. */
export function useField(at: string) {
  const { wrong, locked } = useContext(FormContext);
  return { wrong: wrong[at], locked: locked.includes(at.split('.')[0]!) };
}

export const LockMark = () => <Lock aria-label="Locked" role="img" className="inline size-3.5 shrink-0 text-soft" />;
/** Text that you can read here, but not change. */
export const Shown = ({ label, children }: { label: ReactNode; children: ReactNode }) => (
  <div className="min-w-0">
    <p className="font-medium">{label}</p>
    <div className="mt-1.5 break-words whitespace-pre-line">{children}</div>
  </div>
);

/** What is wrong with a list or a choice. The page goes to it, as to a field. */
export const WrongText = ({ at, id }: { at: string; id?: string }) => {
  const { wrong } = useField(at);
  return wrong ? <p id={id} data-wrong tabIndex={-1} className="rounded-sm text-small text-red outline-none focus-visible:outline-2 focus-visible:outline-ring">{wrong}</p> : null;
};

type Kind = 'text' | 'whole' | 'number' | 'command' | 'lines';
type TextProps = { at: string; label: string; help?: ReactNode; kind?: Kind; value: string; placeholder?: string; onChange: (value: string) => void };
const AREA = 'resize-none py-1.5 font-mono wrap-anywhere pointer-coarse:py-2.5';

export function TextField({ at, label, help, kind = 'text', value, placeholder, onChange }: TextProps) {
  const { wrong, locked } = useField(at);
  if (locked) return <Shown label={at.includes('.') ? label : <>{label} <LockMark /></>}>{value ? <span className={kind === 'command' || kind === 'lines' ? 'font-mono wrap-anywhere' : ''}>{value}</span> : <span className="text-soft">Not set</span>}</Shown>;
  return (
    <FieldRow label={label} help={help} problem={wrong ? { text: wrong, tone: 'red' } : undefined}>
      {(row) => {
        const props = { ...row, value, placeholder, autoComplete: 'off', spellCheck: kind === 'text' };
        switch (kind) {
          case 'text':
            return <Input {...props} onChange={(event) => onChange(event.target.value)} />;
          case 'whole':
          case 'number':
            return <Input {...props} inputMode={kind === 'whole' ? 'numeric' : 'decimal'} className="w-24" onChange={(event) => onChange(event.target.value)} />;
          case 'command': {
            // It gets as high as the command needs, and it stays one line. Enter saves, as in every other field.
            const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            };
            return <Textarea {...props} rows={1} autoCapitalize="none" className={`${AREA} min-h-9 pointer-coarse:min-h-11`} onKeyDown={onKeyDown} onChange={(event) => onChange(event.target.value.replace(/\s*\n\s*/g, ' '))} />;
          }
          case 'lines':
            return <Textarea {...props} rows={2} autoCapitalize="none" className={`${AREA} min-h-14`} onChange={(event) => onChange(event.target.value)} />;
          default:
            return kind satisfies never;
        }
      }}
    </FieldRow>
  );
}

const COVER = 'absolute inset-0 size-full cursor-pointer appearance-none rounded-md outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default';

/** A box to tick. All of its words are the target. */
export function Tick({ at, label, on, onChange }: { at: string; label: string; on: boolean; onChange: (on: boolean) => void }) {
  const { locked } = useField(at);
  return (
    <label className={`relative flex min-h-8 w-fit items-center gap-2 pointer-coarse:min-h-11 ${locked ? 'text-soft' : 'cursor-pointer'}`}>
      <input type="checkbox" checked={on} disabled={locked} onChange={(event) => onChange(event.target.checked)} className={COVER} />
      <span aria-hidden className={`flex size-4.5 shrink-0 items-center justify-center rounded-sm border ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-input'}`}>{on && <Check className="size-3.5" />}</span>
      <span className="min-w-0">{label}</span>
    </label>
  );
}

/** The whole row turns it on or off. */
export function SwitchRow({ at, label, help, on, onChange }: { at: string; label: string; help: ReactNode; on: boolean; onChange: (on: boolean) => void }) {
  const { wrong, locked } = useField(at);
  const id = useId();
  return (
    <div>
      <label className={`relative flex min-h-11 items-center justify-between gap-4 rounded-md ${locked ? '' : 'cursor-pointer'}`}>
        <span id={id} className="font-medium">{label}{locked && <> <LockMark /></>}</span>
        <Switch aria-labelledby={id} aria-describedby={`${id}-help`} checked={on} disabled={locked} onCheckedChange={onChange} className="after:absolute after:inset-0" />
      </label>
      <div id={`${id}-help`} className="text-small text-soft">{help}{wrong && <p className="text-red">{wrong}</p>}</div>
    </div>
  );
}

type OneOfProps<T extends string> = { at: string; label: string; value: T; options: Record<T, Option>; onChange: (value: T) => void };
/** One of a few ways, each with a sentence. The table of them is the whole list, so a new way needs nothing here. */
export function OneOf<T extends string>({ at, label, value, options, onChange }: OneOfProps<T>) {
  const { wrong, locked } = useField(at);
  const id = useId();
  return (
    <div role="radiogroup" aria-label={label} aria-invalid={wrong ? true : undefined} aria-describedby={wrong && `${id}-wrong`} className="space-y-2">
      {(Object.entries(options) as [T, Option][]).map(([one, { name, text, danger }], i) => {
        const on = one === value;
        return (
          <label key={one} className={`relative flex items-start gap-3 rounded-lg px-4 py-2.5 ${on ? 'bg-lift' : 'bg-raised'} ${locked ? '' : 'cursor-pointer hover:bg-lift'}`}>
            <input type="radio" name={id} aria-labelledby={`${id}-${i}`} aria-describedby={`${id}-${i}-text`} checked={on} disabled={locked} onChange={() => onChange(one)} className={`${COVER} rounded-lg border border-line checked:border-text`} />
            <span aria-hidden className={`mt-0.5 size-4.5 shrink-0 rounded-full ${on ? 'border-5 border-text' : 'border border-input'}`} />
            <span className="min-w-0">
              <span id={`${id}-${i}`} className="block font-medium">{name}</span>
              <span id={`${id}-${i}-text`} className={`block text-label font-normal ${danger && on ? 'text-amber' : 'text-soft'}`}>{text}</span>
            </span>
          </label>
        );
      })}
      <WrongText at={at} id={`${id}-wrong`} />
    </div>
  );
}

/** One part of a form. `at` is the field that all of it is about. */
export function Part({ at, title, help, children }: { at: string; title: string; help?: ReactNode; children: ReactNode }) {
  const { locked } = useField(at);
  return (
    <section aria-label={title} className="space-y-3">
      <header>
        <h3 className="text-lead">{title}{locked && <> <LockMark /></>}</h3>
        {help && <p className="mt-0.5 max-w-prose text-label font-normal text-soft">{help}</p>}
      </header>
      {children}
    </section>
  );
}

type RowsProps<T> = {
  at: string;
  /** What one of them is called, such as "check". */
  one: string;
  none: string;
  rows: T[];
  blank: T;
  /** Changes the list as it is at that moment, because a row can come back later. */
  onChange: (change: (rows: T[]) => T[], at: string) => void;
  children: (row: T, at: string, set: (change: Partial<T>, field: keyof T & string) => void) => ReactNode;
};
/** A list that you make longer, shorter, or change in place. */
export function Rows<T extends { name: string }>({ at, one, none, rows, blank, onChange, children }: RowsProps<T>) {
  const { locked } = useField(at);
  const list = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const focus = (find: (list: HTMLElement) => HTMLElement | null | undefined) => setTimeout(() => list.current && find(list.current)?.focus());
  const add = () => {
    onChange((now) => [...now, blank], at);
    focus((all) => [...all.querySelectorAll('li')].at(-1)?.querySelector('input'));
  };
  const remove = (row: T, i: number) => {
    onChange((now) => now.toSpliced(i, 1), at);
    toast(row.name ? `${row.name} is removed.` : `The ${one} is removed.`, () => onChange((now) => now.toSpliced(i, 0, row), at));
    focus((all) => all.querySelector<HTMLElement>('[data-add]'));
  };
  return (
    <div ref={list} className="space-y-2">
      <WrongText at={at} />
      {rows.length === 0 && <p className="text-soft">{none}</p>}
      <ul className="space-y-2 empty:hidden">
        {rows.map((row, i) => (
          <li key={i} aria-label={row.name || `New ${one}`} className="relative rounded-lg bg-panel p-3 pr-12 pointer-coarse:pr-14">
            <div className="space-y-3">
              {children(row, `${at}.${i}`, (change, field) => onChange((now) => now.with(i, { ...now[i]!, ...change }), `${at}.${i}.${field}`))}
            </div>
            {!locked && <Button type="button" variant="ghost" size="icon-sm" title={`Remove this ${one}`} aria-label={`Remove ${row.name || `the new ${one}`}`} onClick={() => remove(row, i)} className="absolute top-2 right-2 text-soft hover:text-text"><X aria-hidden /></Button>}
          </li>
        ))}
      </ul>
      {!locked && <Button type="button" variant="outline" size="sm" data-add onClick={add}><Plus aria-hidden />Add a {one}</Button>}
    </div>
  );
}

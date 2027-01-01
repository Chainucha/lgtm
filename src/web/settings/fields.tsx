import { Check, Lock, Plus, X } from 'lucide-react';
import { createContext, type KeyboardEvent, type ReactNode, useContext, useId, useRef } from 'react';
import { FieldRow } from '@/components/FieldRow.tsx';
import { InfoTip } from '@/components/InfoTip.tsx';
import { Button } from '@/components/ui/button.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Slider } from '@/components/ui/slider.tsx';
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

type Kind = 'text' | 'command' | 'lines';
type TextProps = { at: string; label: string; info?: ReactNode; kind?: Kind; value: string; placeholder?: string; onChange: (value: string) => void };
const AREA = 'resize-none py-1.5 font-mono wrap-anywhere pointer-coarse:py-2.5';

export function TextField({ at, label, info, kind = 'text', value, placeholder, onChange }: TextProps) {
  const { wrong, locked } = useField(at);
  if (locked) return <Shown label={at.includes('.') ? label : <>{label} <LockMark /></>}>{value ? <span className={kind === 'command' || kind === 'lines' ? 'font-mono wrap-anywhere' : ''}>{value}</span> : <span className="text-soft">Not set</span>}</Shown>;
  return (
    <FieldRow label={label} info={info} problem={wrong ? { text: wrong, tone: 'red' } : undefined}>
      {(row) => {
        const props = { ...row, value, placeholder, autoComplete: 'off', spellCheck: kind === 'text' };
        switch (kind) {
          case 'text':
            return <Input {...props} onChange={(event) => onChange(event.target.value)} />;
          case 'command': {
            // It gets as high as the command needs. Only a command that has more lines in the file keeps them. Enter saves, as in every other field.
            const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
              if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            };
            return <Textarea {...props} rows={1} autoCapitalize="none" className={`${AREA} min-h-9 pointer-coarse:min-h-11`} onKeyDown={onKeyDown} onChange={(event) => onChange(value.includes('\n') ? event.target.value : event.target.value.replace(/\s*\n\s*/g, ' '))} />;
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

type NumberProps = {
  at: string; label: string; info?: ReactNode; value: string; onChange: (value: string) => void;
  /** The ends of the slider. You can type more than that. The slider at 0 empties the field. */
  from?: number; to: number;
  /** Without one it is whole. */
  part?: true;
  /** What counts while the field is empty, and its words. */
  empty?: { value: number; text: string };
  /** What the way back to an empty field is called. */
  clear?: string;
};
/** A number that you type or slide. */
export function NumberField({ at, label, info, value, onChange, from = 1, to, part, empty, clear }: NumberProps) {
  const field = useRef<HTMLInputElement>(null);
  const { wrong, locked } = useField(at);
  const shown = value.trim() ? Number(value) : (empty?.value ?? from);
  if (locked) return <Shown label={<>{label} <LockMark /></>}>{value || empty?.text}</Shown>;
  return (
    <FieldRow
      label={label} info={info} problem={wrong ? { text: wrong, tone: 'red' } : undefined}
      aside={empty && (value.trim()
        ? <Button type="button" variant="ghost" size="sm" onClick={() => (onChange(''), field.current?.focus())}>{clear}</Button>
        : <span className="text-small text-soft">{empty.text}</span>)}
    >
      {(row) => (
        <div className="flex items-center gap-4">
          <Input {...row} ref={field} value={value} placeholder={empty && String(empty.value || '')} autoComplete="off" inputMode={part ? 'decimal' : 'numeric'} className="w-20 shrink-0" onChange={(event) => onChange(event.target.value)} />
          <Slider aria-label={`${label}, slider`} aria-valuetext={value.trim() ? undefined : empty?.text} min={from} max={to} value={[Number.isFinite(shown) ? Math.min(Math.max(shown, from), to) : from]} onValueChange={([next]) => onChange(next ? String(next) : '')} className="max-w-md" />
        </div>
      )}
    </FieldRow>
  );
}

const COVER = 'absolute inset-0 size-full cursor-pointer appearance-none rounded-md outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-default';

/** A box to tick. All of its words are the target. */
export function Tick({ at, label, on, onChange }: { at: string; label: string; on: boolean; onChange: (on: boolean) => void }) {
  const { locked } = useField(at);
  return <TickBox on={on} locked={locked} onChange={onChange} className="w-fit items-center">{label}</TickBox>;
}

/** The same box outside of a form. */
export function TickBox({ on, locked = false, onChange, className, children }: { on: boolean; locked?: boolean; onChange: (on: boolean) => void; className: string; children: ReactNode }) {
  return (
    <label className={`relative flex min-h-8 gap-2 pointer-coarse:min-h-11 ${className} ${locked ? 'text-soft' : 'cursor-pointer'}`}>
      <input type="checkbox" checked={on} disabled={locked} onChange={(event) => onChange(event.target.checked)} className={COVER} />
      <span aria-hidden className={`flex size-4.5 shrink-0 items-center justify-center rounded-sm border ${on ? 'border-primary bg-primary text-primary-foreground' : 'border-input'}`}>{on && <Check className="size-3.5" />}</span>
      <span className="min-w-0">{children}</span>
    </label>
  );
}

/** The whole row turns it on or off. */
export function SwitchRow({ at, label, info, warning, on, onChange }: { at: string; label: string; info: ReactNode; warning?: ReactNode; on: boolean; onChange: (on: boolean) => void }) {
  const { wrong, locked } = useField(at);
  const id = useId();
  return (
    <div>
      <div className="relative flex min-h-11 items-center gap-1 rounded-md">
        <label id={id} htmlFor={`${id}-switch`} className="font-medium">{label}{locked && <> <LockMark /></>}</label>
        <InfoTip about={label} className="z-10">{info}</InfoTip>
        <Switch id={`${id}-switch`} aria-labelledby={id} aria-describedby={`${id}-help`} checked={on} disabled={locked} onCheckedChange={onChange} className="ml-auto after:absolute after:inset-0" />
      </div>
      <div id={`${id}-help`} className="text-small"><div className="sr-only">{info}</div>{warning}{wrong && <p className="text-red">{wrong}</p>}</div>
    </div>
  );
}

type OneOfProps<T extends string> = { at: string; label: string; value: T; options: Record<T, Option>; onChange: (value: T) => void };
/** One of a few ways. What each one does is behind its i, and a danger always shows. The table of them is the whole list, so a new way needs nothing here. */
export function OneOf<T extends string>({ at, label, value, options, onChange }: OneOfProps<T>) {
  const { wrong, locked } = useField(at);
  const id = useId();
  const about = useContext(PartInfo);
  return (
    <div role="radiogroup" aria-label={label} aria-invalid={wrong ? true : undefined} aria-describedby={[about, wrong && `${id}-wrong`].filter(Boolean).join(' ') || undefined} className="space-y-2">
      {(Object.entries(options) as [T, Option][]).map(([one, { name, text, danger }], i) => {
        const on = one === value;
        return (
          <div key={one} className={`relative flex min-h-11 items-center gap-1 rounded-lg px-4 py-2 ${on ? 'bg-lift' : 'bg-raised'} ${locked ? '' : 'hover:bg-lift'}`}>
            <input type="radio" name={id} aria-labelledby={`${id}-${i}`} aria-describedby={`${id}-${i}-text`} checked={on} disabled={locked} onChange={() => onChange(one)} className={`${COVER} rounded-lg border border-line checked:border-text`} />
            <span aria-hidden className={`mr-2 size-4.5 shrink-0 rounded-full ${on ? 'border-5 border-text' : 'border border-input'}`} />
            <div className="min-w-0">
              <p id={`${id}-${i}`} className="font-medium">{name}</p>
              {danger && <p className={`text-small ${on ? 'text-amber' : 'text-soft'}`}>{danger}</p>}
              <p id={`${id}-${i}-text`} className="sr-only">{text} {danger}</p>
            </div>
            <InfoTip about={name} className="z-10">{text}</InfoTip>
          </div>
        );
      })}
      <WrongText at={at} id={`${id}-wrong`} />
    </div>
  );
}

/** The id of what a part means, so that a field in it can say it too. */
export const PartInfo = createContext<string | undefined>(undefined);

/** One part of a form, with a line above it. `at` is the field that all of it is about. */
export function Part({ at, title, info, children }: { at: string; title: string; info?: ReactNode; children: ReactNode }) {
  const { locked } = useField(at);
  const id = useId();
  const about = info ? id : undefined;
  return (
    <section aria-label={title} aria-describedby={about} className="space-y-3">
      <header className="flex min-h-6 items-center gap-1">
        <h3 className="text-lead">{title}{locked && <> <LockMark /></>}</h3>
        {info && <InfoTip about={title}>{info}</InfoTip>}
      </header>
      {info && <div id={id} className="sr-only">{info}</div>}
      <PartInfo value={about}>{children}</PartInfo>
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

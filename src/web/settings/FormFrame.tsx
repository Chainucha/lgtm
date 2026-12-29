import { type ReactNode, useEffect, useRef } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { ActButton } from '../components/ActButton.tsx';
import { isHere, useOffline } from '../api.ts';
import { useToast } from '../shell/Toasts.tsx';
import { count } from '../words.ts';
import { FormContext, LockMark } from './fields.tsx';
import type { Form } from './useForm.ts';

type Props<T extends object> = { form: Form<T>; title: ReactNode; intro?: ReactNode; locked: readonly string[]; /** When what you save counts. */ counts: string; children: ReactNode };

/** What every form of settings has: its title, its fields and the bar to save them. */
export function FormFrame<T extends object>({ form, title, intro, locked, counts, children }: Props<T>) {
  const fields = useRef<HTMLFormElement>(null);
  const toast = useToast();
  const { refused, save, changed } = form;
  useEffect(() => {
    if (refused) fields.current?.querySelector<HTMLElement>('[data-wrong], :is(input, textarea, select)[aria-invalid=true]')?.focus();
  }, [refused]);
  const latest = useRef(save);
  latest.current = save;
  useEffect(() => {
    const listen = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.shiftKey || (event.key.toLowerCase() !== 's' && event.code !== 'KeyS')) return;
      event.preventDefault();
      if (changed) void latest.current();
    };
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, [changed]);
  const undo = () => toast('Your changes are gone.', form.undo());
  return (
    <main className="flex min-w-0 flex-1 flex-col">
      <form ref={fields} noValidate className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => (event.preventDefault(), void save())}>
        <div className="relative min-h-0 flex-1 overflow-y-auto">
          <div className="max-w-3xl space-y-4 px-4 pt-3 pb-4 sm:px-6">
            <header className="space-y-1">
              {title}
              <div className="space-y-1 text-soft">{intro}</div>
              {locked.length > 0 && <p className="text-soft"><LockMark /> What has a lock can be changed only on the computer that lgtm runs on.</p>}
            </header>
            <FormContext value={{ wrong: form.wrong, locked }}><div className="divide-y divide-line border-t border-line *:py-6">{children}</div></FormContext>
          </div>
        </div>
        {/* A toast stands above it, so that you can still save. */}
        <div data-save-bar className="flex shrink-0 flex-wrap items-center justify-end gap-x-6 gap-y-3 border-t border-line bg-header px-4 py-3 sm:px-6 max-sm:py-2">
          <div className="min-w-0 flex-auto"><State form={form} counts={counts} /></div>
          <div className="flex gap-2">
            {changed && <Button type="button" variant="outline" aria-disabled={form.busy || undefined} className="aria-disabled:cursor-default aria-disabled:opacity-50" onClick={() => form.busy || undo()}>Undo changes</Button>}
            <ActButton type="submit" busy={form.busy || !changed || form.outOfDate}>{form.busy ? 'Saving' : 'Save'}</ActButton>
          </div>
        </div>
      </form>
    </main>
  );
}

function State<T extends object>({ form: { changed, outOfDate, failed, wrong, busy, justSaved, takeNewest }, counts }: { form: Form<T>; counts: string }) {
  const offline = useOffline();
  const all = Object.keys(wrong).length;
  if (offline && changed) return <p role="status" className="text-soft">{isHere() ? 'lgtm is not running.' : 'Your computer does not answer.'} Your changes are kept here.</p>;
  if (outOfDate) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <p className="min-w-0 flex-auto basis-56 text-amber">The file changed after you started. Load it again, and what you changed stays.</p>
        <Button type="button" variant="outline" size="sm" onClick={takeNewest}>Load it again</Button>
      </div>
    );
  }
  if (failed) return <p role="alert" className="break-words text-red">{failed}</p>;
  if (all) return <p role="alert" className="text-red">{count(all, 'thing')} to fix.{wrong[''] && ` ${wrong['']}`}</p>;
  return <p role="status" className="text-soft">{busy ? '' : changed ? 'Not saved yet' : justSaved ? <span className="text-text">Saved. {counts}</span> : 'No changes'}</p>;
}

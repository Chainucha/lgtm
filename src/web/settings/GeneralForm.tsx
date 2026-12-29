import type { ReactNode } from 'react';
import type { GeneralLine, GeneralToSave, Settings } from '../../server/settings.ts';
import { isHere } from '../api.ts';
import { SwitchRow, TextField } from './fields.tsx';
import { FormFrame } from './FormFrame.tsx';
import { readSettingsText, type SettingsText, settingsText } from './forms.ts';
import { useForm } from './useForm.ts';

const COUNTS = 'It counts from now on.';
const bodyOf = (settings: Settings): Omit<GeneralToSave, 'version'> => ({ settings });
const Code = ({ children }: { children: string }) => <code className="font-mono break-words text-text">{children}</code>;

type Props = { line: GeneralLine & { problem: null }; title: ReactNode; intro: ReactNode; locked: (keyof Settings)[]; load: () => Promise<void> };
export function GeneralForm({ line, title, intro, locked, load }: Props) {
  const form = useForm({ place: null, saved: { text: settingsText(line.settings), version: line.version }, read: readSettingsText, path: '/api/settings/general', bodyOf, load });
  const { text } = form;
  const field = (at: Exclude<keyof SettingsText, 'tailscale'>) => ({ at, value: text[at], onChange: (value: string) => form.edit((now) => ({ ...now, [at]: value }), at) });
  return (
    <FormFrame form={form} title={title} intro={<><p>For all projects. What you save counts from now on.</p>{intro}</>} locked={locked} counts={COUNTS}>
      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-3">
        <TextField {...field('agents_at_once')} kind="whole" label="Agents at once" help="How many agents work at the same time, over all projects." />
        <TextField {...field('open_tasks_per_project')} kind="whole" label="Open tasks per project" help="No new task starts in a project that has this many." />
        <TextField {...field('silent_minutes')} kind="number" label="Silent minutes" help="A task turns red when lgtm heard nothing from it for longer." />
      </div>
      <TextField {...field('wiki')} label="Wiki folder (optional)" help="The folder that has the index.md of your wiki. New tasks get the pages that fit, and the adviser adds lessons to it." />
      <TextField {...field('lessons_after')} kind="whole" label="Lessons after (optional)" help="The adviser reads ended tasks by itself once this many wait. Leave it empty, and it reads them only when you ask." />
      <SwitchRow
        at="tailscale" label="Open lgtm from your other devices with Tailscale" on={text.tailscale} onChange={(tailscale) => form.edit((now) => ({ ...now, tailscale }), 'tailscale')}
        help={
          <>
            <p>Lets in the Tailscale account of this computer and nobody else. It also needs <Code>tailscale serve --bg 4517</Code> once in a terminal. When it is off, lgtm opens only on the computer that it runs on.</p>
            {!isHere() && line.settings.tailscale && !text.tailscale && <p role="status" className="mt-1 text-amber">This device then can't open lgtm any more, and you can turn it on again only on the computer.</p>}
          </>
        }
      />
    </FormFrame>
  );
}

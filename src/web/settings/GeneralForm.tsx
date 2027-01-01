import type { ReactNode } from 'react';
import { amount, SUGGESTED_LIMIT } from '../../core/weigh.ts';
import type { GeneralLine, GeneralToSave, Settings, SettingsAnswer } from '../../server/settings.ts';
import { isHere } from '../api.ts';
import { NumberField, OneOf, Part, SwitchRow, TextField } from './fields.tsx';
import { FormFrame } from './FormFrame.tsx';
import { ENV_FILES, FIRST_LIMIT, MERGE, MOST_THOUSANDS, NO_LIMIT, readSettingsText, type SettingsText, settingsText } from './forms.ts';
import { COUNTS, MEANS, MOST, PULL_REQUEST, PullRequestFields, TeamField } from './shared.tsx';
import { useForm } from './useForm.ts';

const bodyOf = (settings: Settings): Omit<GeneralToSave, 'version'> => ({ settings });
const Code = ({ children }: { children: string }) => <code className="font-mono break-words text-text">{children}</code>;

type Props = { line: GeneralLine & { problem: null }; title: ReactNode; intro: ReactNode; teams: SettingsAnswer['teams']; locked: (keyof Settings)[]; load: () => Promise<void> };
export function GeneralForm({ line, title, intro, teams, locked, load }: Props) {
  const form = useForm({ place: null, saved: { text: settingsText(line.settings), version: line.version }, read: readSettingsText, path: '/api/settings/general', bodyOf, load });
  const { text } = form;
  const set = <K extends keyof SettingsText>(at: K, value: SettingsText[K]) => form.edit((now) => ({ ...now, [at]: value }), at);
  const field = (at: 'agents_at_once' | 'open_tasks_per_project' | 'silent_minutes' | 'models' | 'compact_at' | 'wiki' | 'lessons_after') => ({ at, value: text[at], onChange: (value: string) => set(at, value) });
  return (
    <FormFrame form={form} title={title} intro={<><p>Every project follows these, also a new one, until it has a value of its own.</p>{intro}</>} locked={locked} counts={COUNTS}>
      <Part at="merge" title="Merge strategy" info={MEANS.merge}>
        <OneOf at="merge" label="Merge strategy" value={text.merge} options={MERGE} onChange={(merge) => set('merge', merge)} />
      </Part>
      <PullRequestFields counts={{ merge: text.merge, then: text.pull_request.then }} value={text.pull_request} options={PULL_REQUEST} onChange={(value, at) => form.edit((now) => ({ ...now, pull_request: value }), at)} />
      <Part at="team" title="Team" info={MEANS.team}>
        <TeamField team={text.team} teams={teams} onChange={(team) => set('team', team)} />
      </Part>
      <NumberField {...field('open_tasks_per_project')} to={MOST.tasks} label="Open tasks per project" info={MEANS.open_tasks_per_project} />
      <NumberField {...field('silent_minutes')} to={MOST.minutes} part label="Silent minutes" info={MEANS.silent_minutes} />
      <Part at="env_files" title=".env files" info={MEANS.env_files}>
        <OneOf at="env_files" label=".env files" value={text.env_files} options={ENV_FILES} onChange={(files) => set('env_files', files)} />
      </Part>
      <section aria-label="Only here">
        <h3 className="text-lead">Only here</h3>
        <p className="text-label font-normal text-soft">These are for lgtm as a whole, so a project can't have its own.</p>
      </section>
      <NumberField {...field('agents_at_once')} to={MOST.agents} label="Agents at once" info="How many agents work at the same time, over all projects." />
      <TextField
        {...field('models')} kind="lines" label="Models, cheapest first"
        info="The planner can choose one of these for a later step of its task, and so can you on the page of the task. Write one on each line, from the cheapest to the strongest, like opus or claude-opus-5-6. For high-risk work lgtm takes only the last one from the planner."
      />
      <NumberField
        {...field('compact_at')} from={100} to={MOST_THOUSANDS} part label="Compact at, in thousand tokens (optional)" empty={{ value: 0, text: "Claude's own size" }} clear="Let Claude decide"
        info="An agent of lgtm sums up its conversation shortly before it is this long. A token is a piece of a word, and 100 thousand are roughly 75,000 English words. A smaller size costs less, but the agent forgets details, and Claude stops an agent that fills it again at once with big files. It counts for agents that start from now on. Your own chats keep their size."
      />
      <SwitchRow
        at="token_limit.on" label="Limit the tokens of each task" on={text.token_limit.on} onChange={(on) => set('token_limit', on ? FIRST_LIMIT : NO_LIMIT)}
        info={`Before each step lgtm looks at what the task used so far. Over the limit the task stops and asks you. A step that runs is never cut off, so a task can use more than its limit. You can raise the limit for one task on its page. A loop on auto always has a limit. When this is off, it gets ${amount(SUGGESTED_LIMIT)}.`}
      />
      {text.token_limit.on && (
        <NumberField
          at="token_limit" value={text.token_limit.millions} onChange={(millions) => set('token_limit', { on: true, millions })} to={MOST.millions} part label="Limit for each task, in million weighted tokens"
          info={`Weighted by price, as input tokens of the same model: output counts 5 times, and what is read from the cache counts at most a tenth. It is no amount of money. ${amount(SUGGESTED_LIMIT)} is a good start.`}
        />
      )}
      <TextField {...field('wiki')} label="Wiki folder (optional)" info="The folder that has the index.md of your wiki. New tasks get the pages that fit, and the adviser adds lessons to it." />
      <NumberField
        {...field('lessons_after')} from={0} to={MOST.lessons} label="Lessons after (optional)" empty={{ value: 0, text: 'Only when you ask' }} clear="Only when I ask"
        info="The adviser reads ended tasks by itself once this many wait. Leave it empty, and it reads them only when you ask."
      />
      <SwitchRow
        at="tailscale" label="Open lgtm from your other devices with Tailscale" on={text.tailscale} onChange={(tailscale) => set('tailscale', tailscale)}
        info={<>Lets in the Tailscale account of this computer and nobody else. It also needs <Code>tailscale serve --bg 4517</Code> once in a terminal. When it is off, lgtm opens only on the computer that it runs on.</>}
        warning={!isHere() && line.settings.tailscale && !text.tailscale && <p role="status" className="mt-1 text-amber">This device then can't open lgtm any more, and you can turn it on again only on the computer.</p>}
      />
    </FormFrame>
  );
}

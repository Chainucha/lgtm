import type { ReactNode } from 'react';
import type { ProjectFile, ProjectLine, ProjectToSave, Settings, SettingsAnswer } from '../../server/settings.ts';
import { NumberField, OneOf, Part, Rows, Shown, TextField, Tick, useField } from './fields.tsx';
import { FormFrame } from './FormFrame.tsx';
import { type CheckText, ENV_FILES, HOW, MERGE, NEW_CHECK, NEW_RISKY, NEW_SCRIPT, type ProjectText, projectText, readProjectText, type RiskyText, sameAsGeneral, type ScriptText, THEN } from './forms.ts';
import { MEANS, MOST, PROJECT_COUNTS, PullRequestFields, TeamField } from './shared.tsx';
import { useForm } from './useForm.ts';

const bodyOf = (project: ProjectFile): Omit<ProjectToSave, 'version'> => ({ project });

type Props = { line: ProjectLine & { problem: null }; title: ReactNode; /** What counts where this project has no value of its own. */ general: Settings; teams: SettingsAnswer['teams']; locked: (keyof ProjectFile)[]; load: () => Promise<void> };
export function ProjectForm({ line, title, general, teams, locked, load }: Props) {
  const form = useForm({ place: line.id, saved: { text: projectText(line.project), version: line.version }, read: readProjectText, path: `/api/settings/projects/${encodeURIComponent(line.id)}`, bodyOf, load });
  const { text } = form;
  const set = <K extends keyof ProjectText>(key: K, value: ProjectText[K], at: string = key) => form.edit((now) => ({ ...now, [key]: value }), at);
  const site = (change: Partial<ProjectText['site']>, at: string) => form.edit((now) => ({ ...now, site: { ...now.site, ...change } }), at);
  const number = (at: 'open_tasks_per_project' | 'silent_minutes') => ({ at, value: text[at], onChange: (value: string) => set(at, value), empty: { value: general[at], text: 'Same as General' }, clear: 'Use General' });
  return (
    <FormFrame form={form} title={title} intro={<p>What you set here comes before <a href="#/settings" className="rounded-sm underline underline-offset-4 hover:text-text focus-visible:outline-2 focus-visible:outline-ring">General</a>.</p>} locked={locked} counts={PROJECT_COUNTS}>
      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        <TextField at="name" label="Name" value={text.name} onChange={(name) => set('name', name)} />
        <Folder folder={text.folder} />
      </div>

      <Part at="merge" title="Merge strategy" info={MEANS.merge}>
        <OneOf at="merge" label="Merge strategy" value={text.merge} options={sameAsGeneral(MERGE, general.merge)} onChange={(merge) => set('merge', merge)} />
      </Part>
      <PullRequestFields
        counts={{ merge: text.merge || general.merge, then: text.pull_request.then || general.pull_request.then }} value={text.pull_request}
        options={{ then: sameAsGeneral(THEN, general.pull_request.then), how: sameAsGeneral(HOW, general.pull_request.how) }}
        onChange={(value, at) => set('pull_request', value, at)}
      />
      <Part at="team" title="Team" info={MEANS.team}>
        <TeamField team={text.team} teams={teams} general={general.team} onChange={(team) => set('team', team)} />
      </Part>
      <NumberField {...number('open_tasks_per_project')} to={MOST.tasks} label="Open tasks" info={MEANS.open_tasks_per_project} />
      <NumberField {...number('silent_minutes')} to={MOST.minutes} part label="Silent minutes" info={MEANS.silent_minutes} />
      <Part at="env_files" title=".env files" info={MEANS.env_files}>
        <OneOf at="env_files" label=".env files" value={text.env_files} options={sameAsGeneral(ENV_FILES, general.env_files)} onChange={(files) => set('env_files', files)} />
      </Part>

      <Part at="checks" title="Checks" info={<>What lgtm runs to test the work. A test command that writes a JUnit list to <Code>{'{results}'}</Code> can prove a decision.</>}>
        <Rows<CheckText> at="checks" one="check" none="No checks. lgtm then tests nothing by itself." rows={text.checks} blank={NEW_CHECK} onChange={(change, at) => form.edit((now) => ({ ...now, checks: change(now.checks) }), at)}>
          {(check, at, change) => (
            <>
              <TextField at={`${at}.name`} label="Name" value={check.name} onChange={(name) => change({ name }, 'name')} />
              <TextField at={`${at}.run`} label="Command" kind="command" value={check.run} onChange={(run) => change({ run }, 'run')} />
              <NumberField at={`${at}.minutes`} label="Minutes" info="lgtm stops the check when it takes longer." to={MOST.minutes} part value={check.minutes} onChange={(minutes) => change({ minutes }, 'minutes')} />
              <Tick at={`${at}.once`} label="Slow, so agents run only the piece they need" on={check.once} onChange={(once) => change({ once }, 'once')} />
            </>
          )}
        </Rows>
      </Part>

      <Part at="site" title="Site" info="lgtm starts the site to take pictures of its pages, and closes it again.">
        <Tick at="site.on" label="lgtm can start the site of this project" on={text.site.on} onChange={(on) => site({ on }, 'site')} />
        {text.site.on && (
          <div className="space-y-3 rounded-lg bg-panel p-3">
            <TextField at="site.run" label="Command" kind="command" placeholder="npm run dev -- --port {port}" info={<>It must have <Code>{'{port}'}</Code>, because lgtm chooses a free port.</>} value={text.site.run} onChange={(run) => site({ run }, 'site.run')} />
            <TextField at="site.address" label="Address" placeholder="http://localhost:3000" info="Where you open the site yourself." value={text.site.address} onChange={(address) => site({ address }, 'site.address')} />
          </div>
        )}
      </Part>

      <Part at="scripts" title="Scripts" info="Small programs of the project. Agents use these before they write their own.">
        <Rows<ScriptText> at="scripts" one="script" none="No scripts." rows={text.scripts} blank={NEW_SCRIPT} onChange={(change, at) => form.edit((now) => ({ ...now, scripts: change(now.scripts) }), at)}>
          {(script, at, change) => (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <TextField at={`${at}.name`} label="Name" value={script.name} onChange={(name) => change({ name }, 'name')} />
                <TextField at={`${at}.for`} label="What it is for" value={script.for} onChange={(what) => change({ for: what }, 'for')} />
              </div>
              <TextField at={`${at}.run`} label="Command" kind="command" value={script.run} onChange={(run) => change({ run }, 'run')} />
            </>
          )}
        </Rows>
      </Part>

      <Part at="risky" title="Risky changes" info="A change that fits one of these needs a yes of its own, whatever the plan says.">
        <Rows<RiskyText> at="risky" one="risky change" none="None. lgtm asks only for the parts that the plan calls high risk." rows={text.risky} blank={NEW_RISKY} onChange={(change, at) => form.edit((now) => ({ ...now, risky: change(now.risky) }), at)}>
          {(risky, at, change) => (
            <>
              <TextField at={`${at}.name`} label="Name" placeholder="Changes the database" value={risky.name} onChange={(name) => change({ name }, 'name')} />
              <TextField at={`${at}.files`} label="Files" kind="lines" placeholder="db/migrations/**" info={<>One on each line, from the top of the project. <Code>db/**</Code> is all of a folder.</>} value={risky.files} onChange={(files) => change({ files }, 'files')} />
              <TextField at={`${at}.lines`} label="Lines (optional)" kind="command" placeholder="CREATE TABLE|ALTER TABLE" info="A pattern that a changed line must fit. Leave it empty when every change of these files counts." value={risky.lines} onChange={(lines) => change({ lines }, 'lines')} />
              <Tick at={`${at}.database`} label="About the database: ask only when the plan doesn't" on={risky.database} onChange={(database) => change({ database }, 'database')} />
            </>
          )}
        </Rows>
      </Part>
    </FormFrame>
  );
}

const Code = ({ children }: { children: string }) => <code className="font-mono text-text">{children}</code>;

function Folder({ folder }: { folder: string }) {
  const { wrong } = useField('folder');
  return <Shown label="Folder"><span className="break-all text-soft">{folder}</span>{wrong && <span className="block text-small text-red">{wrong}</span>}</Shown>;
}

import type { ReactNode } from 'react';
import { FieldRow } from '@/components/FieldRow.tsx';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select.tsx';
import type { Project, ProjectLine, ProjectToSave, SettingsAnswer } from '../../server/settings.ts';
import { OneOf, Part, Rows, Shown, TextField, Tick, useField } from './fields.tsx';
import { FormFrame } from './FormFrame.tsx';
import { type CheckText, ENV_FILES, MERGE, NEW_CHECK, NEW_RISKY, NEW_SCRIPT, type ProjectText, projectText, readProjectText, type RiskyText, type ScriptText } from './forms.ts';
import { useForm } from './useForm.ts';

const COUNTS = 'The team and the merge strategy count for tasks that start from now on, and all else counts at once.';
const NEW_TASKS = 'Counts for tasks that start from now on.';
const bodyOf = (project: Project): Omit<ProjectToSave, 'version'> => ({ project });

type Props = { line: ProjectLine & { problem: null }; title: ReactNode; teams: SettingsAnswer['teams']; locked: (keyof Project)[]; load: () => Promise<void> };
export function ProjectForm({ line, title, teams, locked, load }: Props) {
  const form = useForm({ place: line.id, saved: { text: projectText(line.project), version: line.version }, read: readProjectText, path: `/api/settings/projects/${encodeURIComponent(line.id)}`, bodyOf, load });
  const { text } = form;
  const set = <K extends keyof ProjectText>(key: K, value: ProjectText[K], at: string = key) => form.edit((now) => ({ ...now, [key]: value }), at);
  const site = (change: Partial<ProjectText['site']>, at: string) => form.edit((now) => ({ ...now, site: { ...now.site, ...change } }), at);
  return (
    <FormFrame form={form} title={title} locked={locked} counts={COUNTS}>
      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        <TextField at="name" label="Name" value={text.name} onChange={(name) => set('name', name)} />
        <Folder folder={text.folder} />
      </div>

      <Part at="merge" title="Merge strategy" help={NEW_TASKS}>
        <OneOf at="merge" label="Merge strategy" value={text.merge} options={MERGE} onChange={(merge) => set('merge', merge)} />
      </Part>
      <Part at="team" title="Team" help={NEW_TASKS}>
        <TeamField team={text.team} teams={teams} onChange={(team) => set('team', team)} />
      </Part>

      <p className="border-t border-line pt-6 text-soft">Everything below counts from now on, also for tasks that are open.</p>

      <Part at="checks" title="Checks" help={<>What lgtm runs to test the work. A test command that writes a JUnit list to <Code>{'{results}'}</Code> can prove a decision.</>}>
        <Rows<CheckText> at="checks" one="check" none="No checks. lgtm then tests nothing by itself." rows={text.checks} blank={NEW_CHECK} onChange={(change, at) => form.edit((now) => ({ ...now, checks: change(now.checks) }), at)}>
          {(check, at, change) => (
            <>
              <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
                <TextField at={`${at}.name`} label="Name" value={check.name} onChange={(name) => change({ name }, 'name')} />
                <TextField at={`${at}.minutes`} label="Minutes" kind="number" value={check.minutes} onChange={(minutes) => change({ minutes }, 'minutes')} />
              </div>
              <TextField at={`${at}.run`} label="Command" kind="command" value={check.run} onChange={(run) => change({ run }, 'run')} />
              <Tick at={`${at}.once`} label="Slow, so agents run only the piece they need" on={check.once} onChange={(once) => change({ once }, 'once')} />
            </>
          )}
        </Rows>
      </Part>

      <Part at="site" title="Site" help="lgtm starts the site to take pictures of its pages, and closes it again.">
        <Tick at="site.on" label="lgtm can start the site of this project" on={text.site.on} onChange={(on) => site({ on }, 'site')} />
        {text.site.on && (
          <div className="space-y-3 rounded-lg bg-panel p-3">
            <TextField at="site.run" label="Command" kind="command" placeholder="npm run dev -- --port {port}" help={<>It must have <Code>{'{port}'}</Code>, because lgtm chooses a free port.</>} value={text.site.run} onChange={(run) => site({ run }, 'site.run')} />
            <TextField at="site.address" label="Address" placeholder="http://localhost:3000" help="Where you open the site yourself." value={text.site.address} onChange={(address) => site({ address }, 'site.address')} />
          </div>
        )}
      </Part>

      <Part at="scripts" title="Scripts" help="Small programs of the project. Agents use these before they write their own.">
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

      <Part at="env_files" title=".env files" help="They often hold the keys of the real site. A copy that a task has already stays as it is.">
        <OneOf at="env_files" label=".env files" value={text.env_files} options={ENV_FILES} onChange={(files) => set('env_files', files)} />
      </Part>

      <Part at="risky" title="Risky changes" help="A change that fits one of these needs a yes of its own, whatever the plan says.">
        <Rows<RiskyText> at="risky" one="risky change" none="None. lgtm asks only for the parts that the plan calls high risk." rows={text.risky} blank={NEW_RISKY} onChange={(change, at) => form.edit((now) => ({ ...now, risky: change(now.risky) }), at)}>
          {(risky, at, change) => (
            <>
              <TextField at={`${at}.name`} label="Name" placeholder="Changes the database" value={risky.name} onChange={(name) => change({ name }, 'name')} />
              <TextField at={`${at}.files`} label="Files" kind="lines" placeholder="db/migrations/**" help={<>One on each line, from the top of the project. <Code>db/**</Code> is all of a folder.</>} value={risky.files} onChange={(files) => change({ files }, 'files')} />
              <TextField at={`${at}.lines`} label="Lines (optional)" kind="command" placeholder="CREATE TABLE|ALTER TABLE" help="A pattern that a changed line must fit. Leave it empty when every change of these files counts." value={risky.lines} onChange={(lines) => change({ lines }, 'lines')} />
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

function TeamField({ team, teams, onChange }: { team: string; teams: SettingsAnswer['teams']; onChange: (team: string) => void }) {
  const { wrong, locked } = useField('team');
  const known = teams.find(({ id }) => id === team);
  if (locked) return <p>{known?.name ?? team}</p>;
  return (
    <FieldRow label="Who works on a task" help={known && <>See its steps on <a href={`#/teams/${known.id}`} className="rounded-sm underline underline-offset-4 hover:text-text focus-visible:outline-2 focus-visible:outline-ring">Teams</a>.</>} problem={wrong ? { text: wrong, tone: 'red' } : known ? undefined : { text: `There is no team "${team}" any more. Choose another one.`, tone: 'amber' }}>
      {(props) => (
        <NativeSelect {...props} className="min-w-56" value={team} onChange={(event) => onChange(event.target.value)}>
          {!known && <NativeSelectOption value={team} disabled>{team}, which is gone</NativeSelectOption>}
          {teams.map(({ id, name }) => <NativeSelectOption key={id} value={id}>{name}</NativeSelectOption>)}
        </NativeSelect>
      )}
    </FieldRow>
  );
}

import { useContext } from 'react';
import { FieldRow } from '@/components/FieldRow.tsx';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select.tsx';
import type { SettingsAnswer } from '../../server/settings.ts';
import { PartInfo, useField } from './fields.tsx';

type Teams = SettingsAnswer['teams'];
export const nameOfTeam = (teams: Teams, team: string) => teams.find(({ id }) => id === team)?.name ?? team;

type Props = { team: string; teams: Teams; /** The team under General, for a project that can do without one of its own. */ general?: string; onChange: (team: string) => void };
export function TeamField({ team, teams, general, onChange }: Props) {
  const { wrong, locked } = useField('team');
  const about = useContext(PartInfo);
  const counts = team || general || '';
  const isGone = !teams.some(({ id }) => id === counts);
  if (locked) return <p>{nameOfTeam(teams, counts)}</p>;
  return (
    <FieldRow
      label="Who works on a task" describedBy={about}
      help={!isGone && <>See its steps on <a href={`#/teams/${counts}`} className="rounded-sm underline underline-offset-4 hover:text-text focus-visible:outline-2 focus-visible:outline-ring">Teams</a>.</>}
      problem={wrong ? { text: wrong, tone: 'red' } : isGone ? { text: `There is no team "${counts}" any more. Choose another one.`, tone: 'amber' } : undefined}
    >
      {(props) => (
        <NativeSelect {...props} className="min-w-56" value={team} onChange={(event) => onChange(event.target.value)}>
          {general !== undefined && <NativeSelectOption value="">Same as General: {nameOfTeam(teams, general)}</NativeSelectOption>}
          {isGone && team && <NativeSelectOption value={team} disabled>{team}, which is gone</NativeSelectOption>}
          {teams.map(({ id, name }) => <NativeSelectOption key={id} value={id}>{name}</NativeSelectOption>)}
        </NativeSelect>
      )}
    </FieldRow>
  );
}

/** What each setting means that General and a project both have, so both say the same. */
export const MEANS = {
  merge: 'What happens with the work after your yes. It counts for tasks that start from now on.',
  team: 'The agents and steps that a task goes through. It counts for tasks that start from now on.',
  env_files: 'They often hold the keys of the real site. It counts at once, but a copy that a task has already stays as it is.',
  open_tasks_per_project: 'No new task starts in a project that has this many open.',
  silent_minutes: 'A task turns red when lgtm heard nothing from it for longer.',
};
export const COUNTS = 'The team and the merge strategy count for tasks that start from now on, and all else counts at once.';
/** The ends of the sliders. */
export const MOST = { agents: 10, tasks: 10, minutes: 60, lessons: 20 };

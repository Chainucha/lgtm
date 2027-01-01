import { type ReactNode, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import type { ProjectFile, ProjectLine, SettingsAnswer } from '../../server/settings.ts';
import { useRepeated } from '../api.ts';
import { EmptyState, GhostCards } from '../shell/EmptyState.tsx';
import { nameInAddress } from '../shell/pages.ts';
import { PickList, PickMenu, type PickRow } from '../shell/PickList.tsx';
import { useMedia } from '../shell/useMedia.ts';
import { MERGE } from './forms.ts';
import { GeneralForm } from './GeneralForm.tsx';
import { ProjectForm } from './ProjectForm.tsx';
import { type Place, useDrafts } from './useForm.ts';

const EVERY_MS = 5_000;
const inAddress = (): Place => nameInAddress('settings');
const addressOf = (place: Place) => (place === null ? '#/settings' : `#/settings/${encodeURIComponent(place)}`);

function stateOf(problem: string | null, changed: boolean, says: string): PickRow['state'] {
  if (problem) return { text: "Can't be read", tone: 'red' };
  return changed ? { text: 'Not saved', tone: 'amber' } : { text: says, tone: 'soft' };
}

export function SettingsPage() {
  const { value, problem, load } = useRepeated<SettingsAnswer>('/api/settings', EVERY_MS);
  const hasDraft = useDrafts();
  const [asked, setAsked] = useState(inAddress);
  const wide = useMedia('(min-width: 1280px)');
  const phone = useMedia('(max-width: 639.9px)');
  useEffect(() => {
    const change = () => setAsked(inAddress());
    window.addEventListener('hashchange', change);
    return () => window.removeEventListener('hashchange', change);
  }, []);
  if (!value) return problem ? <EmptyState title="Nothing to show">{problem.message}</EmptyState> : <GhostCards />;

  const { general, inUse, projects, teams, locked } = value;
  // Their address is also their name here, because a project may be called "general".
  const mergeOf = ({ merge = inUse.merge }: ProjectFile) => MERGE[merge].name;
  const picks: PickRow[] = [
    { id: addressOf(null), to: addressOf(null), name: 'General', state: stateOf(general.problem, hasDraft(null), 'For all projects') },
    ...projects.map((line: ProjectLine) => ({ id: addressOf(line.id), to: addressOf(line.id), name: line.project?.name ?? line.id, state: stateOf(line.problem, hasDraft(line.id), line.project ? mergeOf(line.project) : '') })),
    // These are pages of their own, because nothing there is a setting. Where there is room, Statistics stands beside the others.
    ...(phone ? [{ id: '#/statistics', to: '#/statistics', name: 'Statistics', state: { text: 'Time, tries and tokens of your tasks', tone: 'soft' as const } }] : []),
    { id: '#/database', to: '#/database', name: 'Database', state: { text: 'Space, backups and cleaning up', tone: 'soft' } },
  ];
  const picked = addressOf(asked);
  const name = picks.find(({ id }) => id === picked)?.name ?? 'Choose a project';
  const title = wide ? <h2 className="truncate text-title">{name}</h2> : <PickMenu title={name} picks={picks} picked={picked} />;
  const project = projects.find(({ id }) => id === asked);
  const broken = (text: string) => <Broken title={title} text={text} load={load} />;
  const form = () => {
    if (asked === null) {
      if (general.problem !== null) return broken(general.problem);
      return <GeneralForm line={general} title={title} teams={teams} locked={locked.general} load={load} intro={!projects.length && <p>No projects yet. One appears here when the first task starts in its folder.</p>} />;
    }
    if (!project) return <main className="p-4 sm:p-6">{title}<p className="mt-2">There is no project "{asked}".</p></main>;
    if (project.problem !== null) return broken(project.problem);
    return <ProjectForm key={project.id} line={project} title={title} general={inUse} teams={teams} locked={locked.project} load={load} />;
  };
  return (
    <>
      <h1 className="sr-only">Settings</h1>
      <div className="flex min-h-0 flex-1">
        {wide && <PickList label="Settings of" picks={picks} picked={picked} />}
        {form()}
      </div>
    </>
  );
}

const Broken = ({ title, text, load }: { title: ReactNode; text: string; load: () => Promise<void> }) => (
  <main className="min-w-0 flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
    {title}
    <p className="text-red">lgtm can't read this file. Correct it in an editor on the computer that lgtm runs on.</p>
    <p className="rounded-lg bg-well p-4 font-mono text-small break-words whitespace-pre-wrap">{text}</p>
    <Button variant="outline" onClick={() => void load()}>Look again</Button>
  </main>
);
